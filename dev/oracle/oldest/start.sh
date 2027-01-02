#!/usr/bin/env bash
# Copyright (c) 2025, Oracle and/or its affiliates. All rights reserved

set -Eeuxo pipefail # https://vaneyckt.io/posts/safer_bash_scripts_with_set_euxo_pipefail/
cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" # https://stackoverflow.com/a/17744637

docker compose -p sequelize-oracle-oldest down --remove-orphans
./../../pull-images.sh sequelize-oracle-oldest
docker compose -p sequelize-oracle-oldest up -d

export HEALTHCHECK_TIMEOUT=300
if ! ./../../wait-until-healthy.sh sequelize-oracle-oldest; then
  # The image sometimes fails to set the password (ORA-04021) and exits. A new container starts fine.
  docker compose -p sequelize-oracle-oldest down
  docker compose -p sequelize-oracle-oldest up -d
  ./../../wait-until-healthy.sh sequelize-oracle-oldest
fi

docker cp ../privileges.sql sequelize-oracle-oldest:/opt/oracle/.
docker exec sequelize-oracle-oldest sqlplus -L system/password@localhost:1521/XEPDB1 @privileges.sql

DIALECT=oracle node --import @oxc-node/core/register ../../check-connection.ts
