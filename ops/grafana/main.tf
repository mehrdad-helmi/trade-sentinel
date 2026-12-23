terraform {
  required_version = ">= 1.5"
  required_providers {
    grafana = {
      source  = "grafana/grafana"
      version = ">= 5.3, < 6.0"
    }
  }
}

# Configure the provider through the operator environment. Use a protected state backend.
provider "grafana" {}

variable "prometheus_uid" {
  type = string
}
variable "telegram_token" {
  type      = string
  sensitive = true
}
variable "telegram_chat" {
  type      = string
  sensitive = true
}

resource "grafana_folder" "houston" {
  title = "Houston uptime"
}
data "grafana_synthetic_monitoring_probes" "public" {}
resource "grafana_synthetic_monitoring_check" "chita" {
  job       = "chita-production-availability"
  target    = "https://chita.pro/healthz"
  enabled   = true
  frequency = 60000
  timeout   = 5000
  probes = [
    data.grafana_synthetic_monitoring_probes.public.probes.Frankfurt,
    data.grafana_synthetic_monitoring_probes.public.probes.Ohio
  ]
  settings {
    http {
      method                          = "GET"
      ip_version                      = "V4"
      no_follow_redirects             = true
      valid_status_codes              = [200]
      fail_if_body_not_matches_regexp = ["\"ok\"[[:space:]]*:[[:space:]]*true"]
    }
  }
}
resource "grafana_apps_notifications_receiver_v1beta1" "uptime" {
  metadata { uid = "houston-uptime" }
  spec {
    title = "Houston external uptime"
    telegram_v1 {
      uid                     = "houston-uptime-telegram"
      token                   = var.telegram_token
      chat_id                 = var.telegram_chat
      disable_resolve_message = false
    }
  }
}

locals {
  # Require two recent results. An absent probe is not a failed probe.
  probes = "last_over_time(probe_success{job=\"${grafana_synthetic_monitoring_check.chita.job}\",instance=\"${grafana_synthetic_monitoring_check.chita.target}\"}[90s])"
}
resource "grafana_rule_group" "uptime" {
  name             = "Chita public availability"
  folder_uid       = grafana_folder.houston.uid
  interval_seconds = 60
  rule {
    name           = "Chita unavailable from both locations"
    condition      = "B"
    for            = "2m"
    no_data_state  = "KeepLast"
    exec_err_state = "KeepLast"
    annotations = {
      summary = "Check public access to Chita and PostgreSQL connectivity."
    }
    data {
      ref_id         = "A"
      datasource_uid = var.prometheus_uid
      relative_time_range {
        from = 180
        to   = 0
      }
      model = jsonencode({
        refId   = "A"
        expr    = "max(${local.probes}) and (count(${local.probes}) == 2)"
        instant = true
        range   = false
      })
    }
    data {
      ref_id         = "B"
      datasource_uid = "__expr__"
      relative_time_range {
        from = 0
        to   = 0
      }
      model = jsonencode({
        refId      = "B"
        type       = "math"
        expression = "$A == 0"
        datasource = { type = "__expr__", uid = "__expr__" }
      })
    }
    notification_settings {
      contact_point   = grafana_apps_notifications_receiver_v1beta1.uptime.spec.title
      group_wait      = "0s"
      group_interval  = "1m"
      repeat_interval = "120h"
    }
  }
}
