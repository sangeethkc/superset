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
import {
  parseScriptStudioYaml,
  SCRIPT_STUDIO_API_VERSION,
  serializeScriptStudioYaml,
} from './specification';

const validDocument = (overrides = '') => `
apiVersion: ${SCRIPT_STUDIO_API_VERSION}
kind: Dashboard
metadata:
  name: operations
  title: Operations
spec:
  datasets:
    - name: events
      id: 7
  charts:
    - id: event-volume
      title: Event volume
      type: echarts_timeseries_line
      dataset: events
      timeColumn: __timestamp
      timeRange: Last 7 days
      rowLimit: 5000
      metrics:
        - count
  layout:
    - chart: event-volume
      row: 0
      column: 0
      width: 12
${overrides}`;

describe('parseScriptStudioYaml', () => {
  it('parses a valid dashboard document', () => {
    const result = parseScriptStudioYaml(validDocument());

    expect(result.diagnostics).toEqual([]);
    expect(result.document?.metadata.title).toBe('Operations');
    expect(result.document?.spec.charts).toHaveLength(1);
  });

  it('reports YAML syntax errors with source locations', () => {
    const result = parseScriptStudioYaml('apiVersion: [unterminated');

    expect(result.document).toBeUndefined();
    expect(result.diagnostics[0]).toMatchObject({
      severity: 'error',
      line: 1,
    });
  });

  it('rejects unsupported API versions', () => {
    const result = parseScriptStudioYaml(
      validDocument().replace(SCRIPT_STUDIO_API_VERSION, 'scriptstudio.superset.io/v2'),
    );

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining('Unsupported apiVersion'),
        }),
      ]),
    );
  });

  it('rejects charts that reference unknown datasets', () => {
    const result = parseScriptStudioYaml(
      validDocument().replace('dataset: events', 'dataset: missing'),
    );

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining('references unknown dataset'),
        }),
      ]),
    );
  });

  it('rejects duplicate chart identifiers', () => {
    const result = parseScriptStudioYaml(
      validDocument().replace(
        '  layout:',
        '    - id: event-volume\n      title: Duplicate\n      type: table\n      dataset: events\n  layout:',
      ),
    );

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining('Duplicate chart id'),
        }),
      ]),
    );
  });

  it('rejects invalid dashboard layout widths', () => {
    const result = parseScriptStudioYaml(
      validDocument().replace('width: 12', 'width: 13'),
    );

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining('width between 1 and 12'),
        }),
      ]),
    );
  });
  it('serializes the canonical document back to valid YAML', () => {
    const parsed = parseScriptStudioYaml(validDocument());

    expect(parsed.document).toBeDefined();
    const serialized = serializeScriptStudioYaml(parsed.document!);
    const roundTrip = parseScriptStudioYaml(serialized);

    expect(roundTrip.diagnostics).toEqual([]);
    expect(roundTrip.document).toEqual(parsed.document);
  });

  it('rejects negative layout coordinates', () => {
    const result = parseScriptStudioYaml(
      validDocument().replace('row: 0', 'row: -1'),
    );

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining('non-negative row/column'),
        }),
      ]),
    );
  });

  it('rejects row limits outside the supported range', () => {
    const result = parseScriptStudioYaml(
      validDocument().replace('rowLimit: 5000', 'rowLimit: 0'),
    );

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining('rowLimit must be an integer'),
        }),
      ]),
    );
  });

  it('rejects layout items that exceed the dashboard grid', () => {
    const result = parseScriptStudioYaml(
      validDocument().replace('column: 0', 'column: 8'),
    );

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining('extends beyond the 12-column grid'),
        }),
      ]),
    );
  });

  it('rejects duplicate chart placements', () => {
    const result = parseScriptStudioYaml(
      validDocument().replace(
        '  layout:',
        '    - chart: event-volume\n      row: 1\n      column: 0\n      width: 12\n  layout:',
      ),
    );

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining('appears more than once in the layout'),
        }),
      ]),
    );
  });

});
