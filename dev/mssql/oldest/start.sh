#!/usr/bin/env bash
set -Eeuxo pipefail # https://vaneyckt.io/posts/safer_bash_scripts_with_set_euxo_pipefail/
cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" # https://stackoverflow.com/a/17744637

docker compose -p sequelize-mssql-oldest down --remove-orphans
./../../pull-images.sh sequelize-mssql-oldest
docker compose -p sequelize-mssql-oldest up -d

./../../wait-until-healthy.sh sequelize-mssql-oldest

docker exec sequelize-mssql-oldest \
  /opt/mssql-tools/bin/sqlcmd -S localhost -U SA -P "Password12!" -Q "CREATE DATABASE sequelize_test; ALTER DATABASE sequelize_test SET READ_COMMITTED_SNAPSHOT ON; ALTER DATABASE sequelize_test SET DELAYED_DURABILITY = FORCED;"

DIALECT=mssql node --import @oxc-node/core/register ../../check-connection.ts
