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
import { render, screen } from '@testing-library/react';
import { SupersetClient } from '@superset-ui/core';
import NativeChartPreview from './NativeChartPreview';

describe('NativeChartPreview', () => {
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

    getSpy.mockRestore();
    postSpy.mockRestore();
  });
});
