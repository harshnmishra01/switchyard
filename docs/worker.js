'use strict';
importScripts('solver.js', 'yard.js', 'planning.js');
onmessage = ({data}) => {
  const { input, method } = data;
  const start = performance.now();
  try {
    postMessage({ ...runPlan(input, method), ms: performance.now() - start });
  } catch (error) {
    postMessage({status:'error', message:error.message});
  }
};
