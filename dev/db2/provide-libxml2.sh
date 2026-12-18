#!/usr/bin/env bash
set -euo pipefail

# The Db2 CLI driver bundled with ibm_db links against libxml2.so.2, which Ubuntu 26.04 replaced with libxml2.so.16.
# This exposes the new library under the old name, as recommended in https://github.com/ibmdb/node-ibm_db/issues/1083
# It does nothing on systems that still provide libxml2.so.2.

libdir=/usr/lib/x86_64-linux-gnu

if [ ! -e "$libdir/libxml2.so.2" ]; then
  [ -e "$libdir/libxml2.so.16" ] || sudo apt-get install --yes libxml2-16
  sudo ln -s "$libdir/libxml2.so.16" "$libdir/libxml2.so.2"
fi
