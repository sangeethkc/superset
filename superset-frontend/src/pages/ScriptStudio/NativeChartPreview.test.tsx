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
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import * as SupersetCore from '@superset-ui/core';
import { SupersetClient } from '@superset-ui/core';
import NativeChartPreview from './NativeChartPreview';

describe('NativeChartPreview', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });
  it('does not execute a database query until the user requests a preview', () => {
    const getSpy = jest.spyOn(SupersetClient, 'get');
    const postSpy = jest.spyOn(SupersetClient, 'post');
    render(
      <NativeChartPreview
        chart={{
          id: 'requests-by-status',
          title: 'Requests by status',
          type: 'echarts_timeseries_line',
          dataset: 'requests',
          metrics: ['count'],
        }}
        datasetId={7}
      />,
    );

    expect(screen.getByRole('button', { name: 'Run native preview' })).toBeVisible();
    expect(getSpy).not.toHaveBeenCalled();
    expect(postSpy).not.toHaveBeenCalled();

  });

  it('rejects an unregistered visualization before requesting dataset data', async () => {
    const registryGet = jest.fn().mockReturnValue(undefined);
    jest.spyOn(SupersetCore, 'getChartMetadataRegistry').mockReturnValue({
      get: registryGet,
    } as never);
    const getSpy = jest.spyOn(SupersetClient, 'get');

    render(
      <NativeChartPreview
        chart={{
          id: 'unsupported',
          title: 'Unsupported chart',
          type: 'not_registered',
          dataset: 'requests',
        }}
        datasetId={7}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Run native preview' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'is not registered in this Superset instance',
    );
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('rejects missing dataset columns before executing the chart query', async () => {
    jest.spyOn(require('@superset-ui/core'), 'getChartMetadataRegistry').mockReturnValue({
      get: jest.fn().mockReturnValue({}),
    } as never);
    jest.spyOn(SupersetClient, 'get').mockResolvedValue({
      json: {
        result: {
          id: 7,
          type: 'table',
          columns: [{ column_name: 'created_at' }],
          metrics: [{ metric_name: 'count' }],
        },
      },
    } as never);
    const postSpy = jest.spyOn(SupersetClient, 'post');

    render(
      <NativeChartPreview
        chart={{
          id: 'requests-by-status',
          title: 'Requests by status',
          type: 'echarts_timeseries_line',
          dataset: 'requests',
          dimensions: ['missing_status'],
          metrics: ['count'],
        }}
        datasetId={7}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Run native preview' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unknown dataset column(s): missing_status',
    );
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('rejects missing saved metrics before executing the chart query', async () => {
    jest.spyOn(require('@superset-ui/core'), 'getChartMetadataRegistry').mockReturnValue({
      get: jest.fn().mockReturnValue({}),
    } as never);
    jest.spyOn(SupersetClient, 'get').mockResolvedValue({
      json: {
        result: {
          id: 7,
          type: 'table',
          columns: [{ column_name: 'created_at' }],
          metrics: [{ metric_name: 'count' }],
        },
      },
    } as never);
    const postSpy = jest.spyOn(SupersetClient, 'post');

    render(
      <NativeChartPreview
        chart={{
          id: 'requests-by-status',
          title: 'Requests by status',
          type: 'echarts_timeseries_line',
          dataset: 'requests',
          metrics: ['unknown_metric'],
        }}
        datasetId={7}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Run native preview' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unknown saved metric(s): unknown_metric',
    );
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('rejects a dataset response for a different dataset id', async () => {
    jest.spyOn(require('@superset-ui/core'), 'getChartMetadataRegistry').mockReturnValue({
      get: jest.fn().mockReturnValue({}),
    } as never);
    jest.spyOn(SupersetClient, 'get').mockResolvedValue({
      json: {
        result: {
          id: 99,
          type: 'table',
          columns: [],
          metrics: [],
        },
      },
    } as never);
    const postSpy = jest.spyOn(SupersetClient, 'post');

    render(
      <NativeChartPreview
        chart={{
          id: 'requests-by-status',
          title: 'Requests by status',
          type: 'echarts_timeseries_line',
          dataset: 'requests',
        }}
        datasetId={7}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Run native preview' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'did not return the requested dataset metadata',
    );
    expect(postSpy).not.toHaveBeenCalled();
  });
});