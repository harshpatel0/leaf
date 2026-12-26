# Security

Leaf can read notifications and files, and LeafDesk can control a phone, so problems here matter.

**Please don't report one in a public issue.** Use **Report a vulnerability** on the repo's Security tab. Say which version, what someone could do with it, and how to see it happen. One person works on Leaf in their spare time, so a reply may take a few days.

Only the newest version gets fixes.

## Checking a download

Get Leaf from [its website](https://harshpatel0.github.io/leaf/download/) or this repo's releases. Each release has a `SHA256SUMS.txt`.

Leaf's APK is signed with a key whose certificate has this SHA-256 fingerprint. `apksigner verify --print-certs Leaf.apk` shows it.

```
254963c261745e154cc7dbb96659e988ebce4f76d0959283639fcafd9ef181d6
```

Android refuses an update to Leaf signed with any other key, and LeafDesk refuses one that isn't signed with its own. The first LeafDesk you install on Windows has no paid certificate, so check it against the list if you're unsure.

## Worth knowing

- Leaf and LeafDesk talk over the Noise protocol. Nobody independent has reviewed how it's used. [How it works](docs/LEAFDESK_PROTOCOL.md).
- Cards from servers and other apps are off until you switch them on. [Their limits](docs/EXTERNAL_CARDS.md#8-limits-and-safety).
- LeafDesk's screen view needs USB or wireless debugging, which gives a computer you allow a lot of control over the phone.
