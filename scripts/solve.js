'use strict';
const { readFileSync } = require('node:fs');
const { runPlan } = require('../docs/planning');
try {
  const input = JSON.parse(readFileSync(process.argv[2] || 0,'utf8'));
  console.log(JSON.stringify(runPlan(input,process.argv[3]),null,2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
