#!/bin/sh
exec sudo -n /usr/local/sbin/sentinel-deploy "$SSH_ORIGINAL_COMMAND"
