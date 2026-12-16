'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const { runPlan } = require('../docs/planning');
const start = performance.now();
const result = runPlan(workerData.input, workerData.method);
parentPort.postMessage({ ...result, ms:performance.now() - start });
