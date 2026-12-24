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
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  getChartMetadataRegistry,
  QueryData,
  QueryFormData,
  SupersetClient,
  SuperChart,
} from '@superset-ui/core';
import type { Dataset } from '@superset-ui/chart-controls';
import { useTheme } from '@apache-superset/core/theme';
import { buildV1ChartDataPayload } from 'src/explore/exploreUtils';
import type { ScriptStudioChart } from './specification';

type PreviewState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; dataset: Dataset; queriesData: QueryData[]; formData: QueryFormData };

type NativeChartPreviewProps = {
  chart: ScriptStudioChart;
  datasetId: number;
};

const NativeChartCanvas = ({
  chart,
  preview,
}: {
  chart: ScriptStudioChart;
  preview: Extract<PreviewState, { status: 'ready' }>;
}) => {
  const theme = useTheme();
  return (
    <div style={{ minHeight: 260, width: '100%' }}>
      <SuperChart
        id={`script-studio-${chart.id}`}
        chartType={chart.type}
        width={320}
        height={260}
        theme={theme}
        formData={preview.formData}
        datasource={preview.dataset}
        queriesData={preview.queriesData}
      />
    </div>
  );
};

const NativeChartPreview = ({
  chart,
  datasetId,
}: NativeChartPreviewProps) => {
  const requestId = useRef(0);
  const [preview, setPreview] = useState<PreviewState>({ status: 'idle' });

  useEffect(() => {
    requestId.current += 1;
    setPreview({ status: 'idle' });
  }, [chart, datasetId]);

  const runPreview = useCallback(async () => {
    const currentRequest = requestId.current + 1;
    requestId.current = currentRequest;
    setPreview({ status: 'loading' });
    try {
      if (!getChartMetadataRegistry().get(chart.type)) {
        throw new Error(
          `Visualization type "${chart.type}" is not registered in this Superset instance.`,
        );
      }

      const datasetResponse = await SupersetClient.get({
        endpoint: `/api/v1/dataset/${datasetId}`,
      });
      const dataset = datasetResponse.json.result as Dataset;
      if (!dataset || dataset.id !== datasetId) {
        throw new Error('Superset did not return the requested dataset metadata.');
      }

      const availableColumns = new Set(
        (dataset.columns ?? []).map(column => column.column_name),
      );
      const availableMetrics = new Set(
        (dataset.metrics ?? []).map(metric => metric.metric_name),
      );
      const missingDimensions = (chart.dimensions ?? []).filter(
        dimension => !availableColumns.has(dimension),
      );
      if (missingDimensions.length) {
        throw new Error(
          `Unknown dataset column(s): ${missingDimensions.join(', ')}.`,
        );
      }
      if (chart.timeColumn && !availableColumns.has(chart.timeColumn)) {
        throw new Error(`Unknown time column "${chart.timeColumn}" on this dataset.`);
      }
      const missingMetrics = (chart.metrics ?? []).filter(
        metric => !availableMetrics.has(metric),
      );
      if (missingMetrics.length) {
        throw new Error(
          `Unknown saved metric(s): ${missingMetrics.join(', ')}. Select metrics defined on the dataset.`,
        );
      }
      const formData = {
        datasource: `${datasetId}__${dataset.type || 'table'}`,
        viz_type: chart.type,
        metrics: chart.metrics ?? [],
        groupby: chart.dimensions ?? [],
        ...(chart.timeColumn ? { granularity_sqla: chart.timeColumn } : {}),
        time_range: chart.timeRange || 'No filter',
        row_limit: chart.rowLimit ?? 10000,
      } as QueryFormData;
      const queryContext = await buildV1ChartDataPayload({
        formData,
        resultFormat: 'json',
        resultType: 'full',
      });
      const queryResponse = await SupersetClient.post({
        endpoint: '/api/v1/chart/data',
        jsonPayload: queryContext,
      });
      const queriesData = queryResponse.json.result;
      if (!Array.isArray(queriesData)) {
        throw new Error('Superset returned an unexpected chart-data response.');
      }
      if (requestId.current === currentRequest) {
        setPreview({ status: 'ready', dataset, queriesData, formData });
      }
    } catch (error) {
      if (requestId.current === currentRequest) {
        setPreview({
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Unable to generate a native chart preview.',
        });
      }
    }
  }, [chart, datasetId]);

  if (preview.status === 'idle') {
    return (
      <button type="button" onClick={runPreview} style={{
        border: '1px solid var(--ant-color-border, #d9d9d9)',
        borderRadius: 6,
        padding: '6px 10px',
        background: 'var(--ant-color-bg-container, #fff)',
        color: 'var(--ant-color-text, #222)',
        cursor: 'pointer',
      }}>Run native preview</button>
    );
  }
  if (preview.status === 'loading') {
    return <div role="status" style={{ padding: 16 }}>Running chart query…</div>;
  }
  if (preview.status === 'error') {
    return (
      <div>
        <div role="alert" style={{ padding: 12, color: 'var(--ant-color-error, #cf1322)', fontSize: 12 }}>
          Preview unavailable: {preview.message}
        </div>
        <button type="button" onClick={runPreview}>Retry preview</button>
      </div>
    );
  }

  return (
    <div>
      <NativeChartCanvas chart={chart} preview={preview} />
      <button type="button" onClick={runPreview} style={{ marginTop: 8 }}>Refresh preview</button>
    </div>
  );
};

export default NativeChartPreview;
