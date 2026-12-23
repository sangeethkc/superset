/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import { dump, JSON_SCHEMA, load } from 'js-yaml';

export const SCRIPT_STUDIO_API_VERSION = 'scriptstudio.superset.io/v1';
export const SCRIPT_STUDIO_KIND = 'Dashboard';

export type ScriptStudioDataset = {
  name: string;
  id: number;
};

export type ScriptStudioChart = {
  id: string;
  title: string;
  type: string;
  dataset: string;
  timeColumn?: string;
  timeRange?: string;
  rowLimit?: number;
  metrics?: string[];
  dimensions?: string[];
  filters?: Array<{ expression: string }>;
};

export type ScriptStudioLayoutItem = {
  chart: string;
  row: number;
  column: number;
  width: number;
  height?: number;
};

export type ScriptStudioDocument = {
  apiVersion: typeof SCRIPT_STUDIO_API_VERSION;
  kind: typeof SCRIPT_STUDIO_KIND;
  metadata: {
    name: string;
    title: string;
    description?: string;
  };
  spec: {
    datasets: ScriptStudioDataset[];
    charts: ScriptStudioChart[];
    filters?: Array<{ name: string; expression: string }>;
    layout: ScriptStudioLayoutItem[];
  };
};

export type ScriptStudioDiagnostic = {
  severity: 'error' | 'warning';
  message: string;
  line?: number;
  column?: number;
};

export type ScriptStudioParseResult = {
  document?: ScriptStudioDocument;
  diagnostics: ScriptStudioDiagnostic[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const isNonNegativeInteger = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 0;

const diagnostic = (message: string): ScriptStudioDiagnostic => ({
  severity: 'error',
  message,
});

export const serializeScriptStudioYaml = (
  document: ScriptStudioDocument,
): string =>
  dump(document, {
    lineWidth: 100,
    noRefs: true,
    sortKeys: false,
  });

export const parseScriptStudioYaml = (source: string): ScriptStudioParseResult => {
  let value: unknown;
  try {
    value = load(source, { schema: JSON_SCHEMA, json: false });
  } catch (error) {
    const yamlError = error as Error & {
      mark?: { line?: number; column?: number };
    };
    return {
      diagnostics: [
        {
          severity: 'error',
          message: yamlError.message,
          line:
            typeof yamlError.mark?.line === 'number'
              ? yamlError.mark.line + 1
              : undefined,
          column:
            typeof yamlError.mark?.column === 'number'
              ? yamlError.mark.column + 1
              : undefined,
        },
      ],
    };
  }

  if (!isRecord(value)) {
    return { diagnostics: [diagnostic('The YAML document must be an object.')] };
  }

  const errors: ScriptStudioDiagnostic[] = [];
  if (value.apiVersion !== SCRIPT_STUDIO_API_VERSION) {
    errors.push(
      diagnostic(
        `Unsupported apiVersion. Expected "${SCRIPT_STUDIO_API_VERSION}".`,
      ),
    );
  }
  if (value.kind !== SCRIPT_STUDIO_KIND) {
    errors.push(diagnostic(`kind must be "${SCRIPT_STUDIO_KIND}".`));
  }

  const metadata = value.metadata;
  if (!isRecord(metadata)) {
    errors.push(diagnostic('metadata must be an object.'));
  } else {
    if (!isNonEmptyString(metadata.name)) {
      errors.push(diagnostic('metadata.name is required.'));
    }
    if (!isNonEmptyString(metadata.title)) {
      errors.push(diagnostic('metadata.title is required.'));
    }
    if (
      metadata.description !== undefined &&
      typeof metadata.description !== 'string'
    ) {
      errors.push(diagnostic('metadata.description must be a string.'));
    }
  }

  const spec = value.spec;
  if (!isRecord(spec)) {
    errors.push(diagnostic('spec must be an object.'));
    return { diagnostics: errors };
  }

  const datasets = spec.datasets;
  const datasetNames = new Set<string>();
  if (!Array.isArray(datasets) || datasets.length === 0) {
    errors.push(diagnostic('spec.datasets must contain at least one dataset.'));
  } else {
    datasets.forEach((dataset, index) => {
      if (
        !isRecord(dataset) ||
        !isNonEmptyString(dataset.name) ||
        !Number.isInteger(dataset.id) ||
        Number(dataset.id) <= 0
      ) {
        errors.push(
          diagnostic(
            `spec.datasets[${index}] requires a non-empty name and positive numeric id.`,
          ),
        );
      } else if (datasetNames.has(dataset.name)) {
        errors.push(diagnostic(`Duplicate dataset name "${dataset.name}".`));
      } else {
        datasetNames.add(dataset.name);
      }
    });
  }

  const charts = spec.charts;
  const chartIds = new Set<string>();
  if (!Array.isArray(charts) || charts.length === 0) {
    errors.push(diagnostic('spec.charts must contain at least one chart.'));
  } else {
    charts.forEach((chart, index) => {
      if (
        !isRecord(chart) ||
        !isNonEmptyString(chart.id) ||
        !isNonEmptyString(chart.title) ||
        !isNonEmptyString(chart.type) ||
        !isNonEmptyString(chart.dataset)
      ) {
        errors.push(
          diagnostic(
            `spec.charts[${index}] requires id, title, type, and dataset strings.`,
          ),
        );
        return;
      }
      if (chartIds.has(chart.id)) {
        errors.push(diagnostic(`Duplicate chart id "${chart.id}".`));
      }
      chartIds.add(chart.id);
      if (!datasetNames.has(chart.dataset)) {
        errors.push(
          diagnostic(
            `Chart "${chart.id}" references unknown dataset "${chart.dataset}".`,
          ),
        );
      }
      for (const field of ['timeColumn', 'timeRange'] as const) {
        if (chart[field] !== undefined && !isNonEmptyString(chart[field])) {
          errors.push(diagnostic('Chart "' + chart.id + '" field "' + field + '" must be a non-empty string.'));
        }
      }
      if (chart.rowLimit !== undefined && (!Number.isInteger(chart.rowLimit) || Number(chart.rowLimit) < 1 || Number(chart.rowLimit) > 100000)) {
        errors.push(diagnostic('Chart "' + chart.id + '" rowLimit must be an integer between 1 and 100000.'));
      }
      for (const field of ['metrics', 'dimensions'] as const) {
        const entries = chart[field];
        if (
          entries !== undefined &&
          (!Array.isArray(entries) || !entries.every(isNonEmptyString))
        ) {
          errors.push(
            diagnostic(`Chart "${chart.id}" field "${field}" must be a list of strings.`),
          );
        }
      }
    });
  }

  const layout = spec.layout;
  if (!Array.isArray(layout) || layout.length === 0) {
    errors.push(diagnostic('spec.layout must contain at least one chart placement.'));
  } else {
    const placedCharts = new Set<string>();
    layout.forEach((item, index) => {
      if (
        !isRecord(item) ||
        !isNonEmptyString(item.chart) ||
        !isNonNegativeInteger(item.row) ||
        !isNonNegativeInteger(item.column) ||
        !Number.isInteger(item.width) ||
        Number(item.width) < 1 ||
        Number(item.width) > 12 ||
        (item.height !== undefined &&
          (!Number.isInteger(item.height) || Number(item.height) < 1))
      ) {
        errors.push(
          diagnostic(
            `spec.layout[${index}] requires chart, non-negative row/column, and width between 1 and 12.`,
          ),
        );
        return;
      }
      if (Number(item.column) + Number(item.width) > 12) {
        errors.push(diagnostic(`Layout item ${index} extends beyond the 12-column grid.`));
      }
      if (!chartIds.has(item.chart)) {
        errors.push(diagnostic(`Layout references unknown chart "${item.chart}".`));
      }
      if (placedCharts.has(item.chart)) {
        errors.push(diagnostic(`Chart "${item.chart}" appears more than once in the layout.`));
      }
      placedCharts.add(item.chart);
    });
  }

  if (errors.length) {
    return { diagnostics: errors };
  }

  return {
    document: value as unknown as ScriptStudioDocument,
    diagnostics: [],
  };
};
