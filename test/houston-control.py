"""Linux helper tests. Replace Docker and use a temporary release lock."""
import importlib.util
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

spec = importlib.util.spec_from_file_location(
    "control", Path(__file__).resolve().parents[1] / "ops/houston-control.py"
)
control = importlib.util.module_from_spec(spec)
spec.loader.exec_module(control)


class Controls(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.lock = Path(temp.name) / "release.lock"
        self.name = control.APPS["staging"][0]
        control.APPS["staging"] = self.name, self.lock
        control.docker = Mock()
        self.reply = Mock()
        self.request = dict(service="staging", action="stop", started="current")

    def test_only_chita_apps(self):
        self.assertEqual(set(control.APPS), {"production", "staging"})
        for target in ({"service": "houston"}, {"service": "postgres"}, {"action": "rm"}):
            with self.assertRaises(KeyError):
                control.execute(self.request | target, self.reply)
        control.docker.assert_not_called()

    def test_wrong_state_name_or_generation(self):
        for row in ("/other running current", f"/{self.name} running old",
                    f"/{self.name} exited current"):
            control.docker.reset_mock()
            control.docker.return_value = "id " + row
            control.execute(self.request, self.reply)
            self.reply.assert_called_with("conflict")
            self.assertEqual(control.docker.call_count, 1)

    def test_release_in_progress(self):
        with self.lock.open("a") as lock:
            control.fcntl.flock(lock, control.fcntl.LOCK_EX)
            with self.assertRaises(BlockingIOError):
                control.execute(self.request, self.reply)
        control.docker.assert_not_called()

    def test_only_verified_id_used(self):
        for action, verb in (("stop", "stop"), ("restart", "restart"), ("resume", "start")):
            state = "exited" if action == "resume" else "running"
            control.docker.return_value = f"id /{self.name} {state} current"
            control.execute(self.request | dict(action=action), self.reply)
            control.docker.assert_called_with(verb, "id", timeout=50)
            self.reply.assert_called_with("completed")


if __name__ == "__main__":
    unittest.main()
