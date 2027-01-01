#!/usr/bin/env bash
set -Eeuxo pipefail # https://vaneyckt.io/posts/safer_bash_scripts_with_set_euxo_pipefail/
cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" # https://stackoverflow.com/a/17744637

docker compose -p sequelize-db2-latest down --remove-orphans
./../../pull-images.sh sequelize-db2-latest
docker compose -p sequelize-db2-latest up -d

HEALTHCHECK_TIMEOUT=600 ./../../wait-until-healthy.sh sequelize-db2-latest

DIALECT=db2 node --import @oxc-node/core/register ../../check-connection.ts
