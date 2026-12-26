# Security

Leaf can read notifications and files, and LeafDesk can control a phone, so problems here matter.

**Please don't report one in a public issue.** Use **Report a vulnerability** on the repo's Security tab. Say which version, what someone could do with it, and how to see it happen. One person works on Leaf in their spare time, so a reply may take a few days.

Only the newest version gets fixes.

## Worth knowing

- Leaf and LeafDesk talk over the Noise protocol. Nobody independent has reviewed how it's used. [How it works](docs/LEAFDESK_PROTOCOL.md).
- Cards from servers and other apps are off until you switch them on. [Their limits](docs/EXTERNAL_CARDS.md#8-limits-and-safety).
- LeafDesk's screen view needs USB or wireless debugging, which gives a computer you allow a lot of control over the phone.
