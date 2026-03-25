// src/lib/monitoring/apiMonitor.js
/**
 * API Call Performance Monitor
 * Wraps API calls to measure network, parsing, and transformation times
 */

import { perfMonitor } from './PerformanceMonitor';

/**
 * Monitor an API call
 * @param {string} endpoint - API endpoint name
 * @param {Function} apiFn - Async function that makes the API call
 * @param {object} metadata - Additional context
 * @returns {Promise} API response
 */
export async function monitorApiCall(endpoint, apiFn, metadata = {}) {
  const opId = perfMonitor.startOperation('API', endpoint, metadata);

  try {
    // Record request start
    perfMonitor.recordPhase(opId, 'request_start');
    const requestStart = performance.now();

    // Make the API call
    const response = await apiFn();
    const networkTime = performance.now() - requestStart;

    // Record response received
    perfMonitor.recordPhase(opId, 'response_received', { 
      networkTime: Math.round(networkTime),
      hasData: !!response
    });

    // Try to detect response size
    let responseSize = 0;
    let recordCount = 0;
    
    if (response) {
      const responseStr = JSON.stringify(response);
      responseSize = responseStr.length;

      // Try to count records
      if (Array.isArray(response)) {
        recordCount = response.length;
      } else if (response.value && Array.isArray(response.value)) {
        recordCount = response.value.length;
      } else if (response.users && Array.isArray(response.users)) {
        recordCount = response.users.length;
      } else if (response.items && Array.isArray(response.items)) {
        recordCount = response.items.length;
      }

      perfMonitor.recordPhase(opId, 'response_parsed', { 
        responseSize,
        responseSizeKB: Math.round(responseSize / 1024 * 100) / 100,
        recordCount
      });
    }

    perfMonitor.endOperation(opId, { 
      success: true,
      networkTime: Math.round(networkTime),
      responseSize,
      recordCount
    });

    return response;
  } catch (error) {
    perfMonitor.recordPhase(opId, 'error_occurred', { error: error.message });
    perfMonitor.endOperation(opId, { 
      success: false, 
      error: error.message,
      errorType: error.name
    });
    throw error;
  }
}

/**
 * Monitor data transformation
 * @param {string} transformName - Name of transformation
 * @param {Function} transformFn - Sync function that transforms data
 * @param {object} metadata - Additional context
 * @returns {*} Transformed data
 */
export function monitorTransform(transformName, transformFn, metadata = {}) {
  const opId = perfMonitor.startOperation('DataProcessing', transformName, metadata);

  try {
    perfMonitor.recordPhase(opId, 'transform_start');
    const result = transformFn();
    
    // Try to detect output size
    let outputSize = 0;
    let outputCount = 0;
    
    if (result) {
      if (Array.isArray(result)) {
        outputCount = result.length;
        outputSize = JSON.stringify(result).length;
      } else if (typeof result === 'object') {
        outputSize = JSON.stringify(result).length;
        outputCount = Object.keys(result).length;
      }
    }

    perfMonitor.recordPhase(opId, 'transform_complete', { 
      outputSize,
      outputCount
    });

    perfMonitor.endOperation(opId, { 
      success: true,
      outputSize,
      outputCount
    });

    return result;
  } catch (error) {
    perfMonitor.endOperation(opId, { 
      success: false, 
      error: error.message 
    });
    throw error;
  }
}

/**
 * Monitor JSON parsing
 * @param {string} operationName - Name for this parse operation
 * @param {string} jsonString - JSON string to parse
 * @returns {*} Parsed object
 */
export function monitorJsonParse(operationName, jsonString) {
  const opId = perfMonitor.startOperation('DataProcessing', `parse_${operationName}`, {
    inputSize: jsonString.length,
    inputSizeKB: Math.round(jsonString.length / 1024 * 100) / 100
  });

  try {
    const result = JSON.parse(jsonString);
    
    perfMonitor.endOperation(opId, { 
      success: true,
      type: typeof result,
      isArray: Array.isArray(result),
      keys: typeof result === 'object' ? Object.keys(result).length : 0
    });

    return result;
  } catch (error) {
    perfMonitor.endOperation(opId, { 
      success: false, 
      error: error.message 
    });
    throw error;
  }
}

/**
 * Monitor JSON stringification
 * @param {string} operationName - Name for this stringify operation
 * @param {*} data - Data to stringify
 * @returns {string} JSON string
 */
export function monitorJsonStringify(operationName, data) {
  const opId = perfMonitor.startOperation('DataProcessing', `stringify_${operationName}`, {
    type: typeof data,
    isArray: Array.isArray(data),
    keys: typeof data === 'object' ? Object.keys(data).length : 0
  });

  try {
    const result = JSON.stringify(data);
    
    perfMonitor.endOperation(opId, { 
      success: true,
      outputSize: result.length,
      outputSizeKB: Math.round(result.length / 1024 * 100) / 100
    });

    return result;
  } catch (error) {
    perfMonitor.endOperation(opId, { 
      success: false, 
      error: error.message 
    });
    throw error;
  }
}
