#!/bin/bash
# Makes the apt and dnf repos, signed and ready to put on the website, from the .deb and .rpm files in a folder.
#   tools/release/repos.sh <folder with them> <new folder> [address]      LEAF_PACKAGES_KEY is the private key, as text
# Needs apt-utils, dpkg-dev, createrepo-c, rpm and gpg. Only the newest of each package is in them. docs/RELEASING.md has the rest.
set -euo pipefail
here=$(dirname "$(realpath "$0")")
from=$(realpath "$1"); mkdir "$2"; out=$(realpath "$2"); at=${3:-https://harshpatel0.github.io/leaf}
public=$here/../../site/leaf-packages.asc

export GNUPGHOME; GNUPGHOME=$(mktemp -d); trap 'gpgconf --kill all; rm -rf "$GNUPGHOME"' EXIT
gpg --batch --quiet --import <<< "${LEAF_PACKAGES_KEY:?}"
id() { gpg --batch --with-colons "$@" | awk -F: '/^fpr/ { print $10; exit }'; }
key=$(id --list-secret-keys)
[ "$key" = "$(id --show-keys "$public")" ] || { echo "That isn't the key in site/leaf-packages.asc" >&2; exit 1; }
sign() { gpg --batch --yes --quiet --local-user "$key" --digest-algo SHA512 "$@"; }

# apt
mkdir -p "$out/apt/pool" "$out/apt/dists/stable/main/binary-amd64"
for deb in "$from"/*.deb; do
  cp "$deb" "$out/apt/pool/$(dpkg-deb -f "$deb" Package)_$(dpkg-deb -f "$deb" Version)_amd64.deb"
done
(
  cd "$out/apt"
  apt-ftparchive packages pool > dists/stable/main/binary-amd64/Packages
  gzip -9nk dists/stable/main/binary-amd64/Packages
  apt-ftparchive -o APT::FTPArchive::Release::Origin=Leaf -o APT::FTPArchive::Release::Label=Leaf -o APT::FTPArchive::Release::Suite=stable \
    -o APT::FTPArchive::Release::Codename=stable -o APT::FTPArchive::Release::Architectures=amd64 -o APT::FTPArchive::Release::Components=main \
    release dists/stable > "$GNUPGHOME/Release"
  mv "$GNUPGHOME/Release" dists/stable/Release
  sign --clearsign -o dists/stable/InRelease dists/stable/Release
  sign --armor --detach-sign -o dists/stable/Release.gpg dists/stable/Release
)
# The key goes inside it, so there's one file to add.
{
  printf 'Types: deb\nURIs: %s/apt\nSuites: stable\nComponents: main\nArchitectures: amd64\nSigned-By:\n' "$at"
  sed 's/^$/./; s/^/ /' "$public"
} > "$out/apt/leaf.sources"

# dnf
mkdir "$out/rpm"
rpmkeys --dbpath "$GNUPGHOME/rpm" --import "$public"
for rpm in "$from"/*.rpm; do
  # One that isn't signed can't be installed on Fedora.
  said=$(LC_ALL=C rpmkeys --dbpath "$GNUPGHOME/rpm" --checksig -v "$rpm") || true
  grep -qiE 'signature.*: OK' <<< "$said" || { echo "$(basename "$rpm") isn't signed with Leaf's key" >&2; exit 1; }
  cp "$rpm" "$out/rpm/$(rpm --dbpath "$GNUPGHOME/rpm" -qp --qf '%{NAME}-%{VERSION}-%{RELEASE}.%{ARCH}.rpm' "$rpm")"
done
createrepo_c --quiet "$out/rpm"
sign --armor --detach-sign -o "$out/rpm/repodata/repomd.xml.asc" "$out/rpm/repodata/repomd.xml"
cp "$public" "$out/rpm/leaf-packages.asc"
cat > "$out/rpm/leaf.repo" <<R
[leaf]
name=Leaf
baseurl=$at/rpm
enabled=1
gpgcheck=1
repo_gpgcheck=1
gpgkey=$at/rpm/leaf-packages.asc
R
