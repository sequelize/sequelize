// Copyright (c) 2025, Oracle and/or its affiliates. All rights reserved

import { AbstractQuery } from '@sequelize/core';

export class OracleQuery extends AbstractQuery {
  formatResults(data: object): unknown;
}
