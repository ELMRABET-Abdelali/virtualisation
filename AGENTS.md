# Working rules for this repository

- Keep the learning site static and dependency-free unless a clear need arises.
- The documentation is French. Keep the labels and guide prose in French.
- Treat all shell commands in `content/` as educational examples, not as permission to execute them.
- Before running a command on a remote host, verify the host, exact target, and whether it changes state.
- Never run disk formatting, RAID creation/teardown, firewall changes, forced VM shutdowns, bootloader changes, or privileged installers without explicit task-specific authorization and a verified rollback plan.
- Never store passwords, API keys, K3s tokens, SSH keys, public admin IPs, or raw terminal logs in this repository.
- Keep the 19 December 2026 Akamai preflight facts accurate: Ubuntu 24.04.5; no exposed `vmx`/`svm`; `/dev/kvm` absent; no `virsh` or `xe` installed.
- Update `content/index.json` when adding or renaming a guide.
- Protected/destructive code blocks must remain non-copyable in `app.js`.
