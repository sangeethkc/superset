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
import Page from './index';

describe('Script Studio', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ result: [] }),
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('keeps YAML and visual dashboard title edits synchronized', async () => {
    render(<Page />);
    await screen.findByText('No matching datasets.');

    fireEvent.click(screen.getByRole('button', { name: 'Visual' }));
    const titleInput = screen.getByLabelText('Dashboard title');
    fireEvent.change(titleInput, {
      target: { value: 'Platform Reliability' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'YAML' }));
    const yamlEditor = screen.getByLabelText('Dashboard YAML specification');
    expect((yamlEditor as HTMLTextAreaElement).value).toContain(
      'title: Platform Reliability',
    );

    fireEvent.change(yamlEditor, {
      target: {
        value: (yamlEditor as HTMLTextAreaElement).value.replace(
          'title: Platform Reliability',
          'title: Cluster Operations',
        ),
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Visual' }));

    expect(screen.getByLabelText('Dashboard title')).toHaveValue(
      'Cluster Operations',
    );
  });

  it('keeps chart edits synchronized with the YAML document', async () => {
    render(<Page />);
    await screen.findByText('No matching datasets.');

    fireEvent.click(screen.getByRole('button', { name: 'Visual' }));
    fireEvent.change(screen.getByLabelText('Chart title cpu-utilization'), {
      target: { value: 'CPU Pressure' },
    });
    fireEvent.change(screen.getByLabelText('Metrics cpu-utilization'), {
      target: { value: 'cpu_usage, cpu_throttled' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'YAML' }));
    expect(
      (screen.getByLabelText('Dashboard YAML specification') as HTMLTextAreaElement)
        .value,
    ).toContain('title: CPU Pressure');
    expect(
      (screen.getByLabelText('Dashboard YAML specification') as HTMLTextAreaElement)
        .value,
    ).toContain('- cpu_throttled');
  });
});
