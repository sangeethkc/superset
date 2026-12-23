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
import React, { useEffect, useState } from 'react';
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
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; dataset: Dataset; queriesData: QueryData[]; formData: QueryFormData };

type NativeChartPreviewProps = {
  chart: ScriptStudioChart;
  datasetId: number;
};

const NativeChartPreview = ({
  chart,
  datasetId,
}: NativeChartPreviewProps) => {
  const theme = useTheme();
  const [preview, setPreview] = useState<PreviewState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    const loadPreview = async () => {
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
        if (active) {
          setPreview({ status: 'ready', dataset, queriesData, formData });
        }
      } catch (error) {
        if (active) {
          setPreview({
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Unable to generate a native chart preview.',
          });
        }
      }
    };
    loadPreview();
    return () => {
      active = false;
    };
  }, [chart, datasetId]);

  if (preview.status === 'loading') {
    return <div role="status" style={{ padding: 16 }}>Loading native preview…</div>;
  }
  if (preview.status === 'error') {
    return (
      <div role="alert" style={{ padding: 12, color: 'var(--ant-color-error, #cf1322)', fontSize: 12 }}>
        Preview unavailable: {preview.message}
      </div>
    );
  }

  return (
    <div style={{ minHeight: 260, width: '100%' }}>
      <SuperChart
        id={`script-studio-${chart.id}`}
        chartType={chart.type}
        width={640}
        height={260}
        theme={theme}
        formData={preview.formData}
        datasource={preview.dataset}
        queriesData={preview.queriesData}
      />
    </div>
  );
};

export default NativeChartPreview;
