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
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  parseScriptStudioYaml,
  serializeScriptStudioYaml,
} from './specification';
import type { ScriptStudioDocument } from './specification';
import NativeChartPreview from './NativeChartPreview';

type Dataset = {
  id: number;
  table_name: string;
  schema?: string | null;
  database?: { database_name?: string };
};

type ScriptChart = {
  id: string;
  title: string;
  dataset: string;
  type: string;
};

const STARTER_SCRIPT = `apiVersion: scriptstudio.superset.io/v1
kind: Dashboard
metadata:
  name: kubernetes-platform-overview
  title: Kubernetes Platform Overview
  description: Operational health at a glance
spec:
  datasets:
    - name: pod_metrics
      id: 12
  charts:
    - id: cpu-utilization
      title: CPU Utilization
      type: echarts_timeseries_line
      dataset: pod_metrics
      timeColumn: __timestamp
      timeRange: Last 7 days
      rowLimit: 10000
      metrics:
        - cpu_usage
    - id: memory-usage
      title: Memory Usage
      type: echarts_timeseries_line
      dataset: pod_metrics
      metrics:
        - memory_working_set
  layout:
    - chart: cpu-utilization
      row: 0
      column: 0
      width: 6
    - chart: memory-usage
      row: 0
      column: 6
      width: 6
`;
const Page = () => {
  const [script, setScript] = useState(STARTER_SCRIPT);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [datasetQuery, setDatasetQuery] = useState('');
  const [datasetState, setDatasetState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [activeTab, setActiveTab] = useState<'preview' | 'validation'>('preview');
  const [copied, setCopied] = useState(false);
  const [editorMode, setEditorMode] = useState<'yaml' | 'visual'>('yaml');

  useEffect(() => {
    let active = true;
    fetch('/api/v1/dataset/?q=(page:0,page_size:100)', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(response => {
        if (!response.ok) {
          throw new Error(`Dataset request failed (${response.status})`);
        }
        return response.json();
      })
      .then(payload => {
        if (active) {
          setDatasets(payload.result ?? []);
          setDatasetState('ready');
        }
      })
      .catch(() => {
        if (active) {
          setDatasetState('error');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const parsedSpecification = useMemo(
    () => parseScriptStudioYaml(script),
    [script],
  );
  const validation = useMemo(() => {
    const errors = parsedSpecification.diagnostics
      .filter(item => item.severity === 'error')
      .map(item => ({
        message: item.message,
        location:
          item.line !== undefined
            ? ` (line ${item.line}${item.column ? `, column ${item.column}` : ''})`
            : '',
      }));
    const charts: ScriptChart[] =
      parsedSpecification.document?.spec.charts.map(chart => ({
        id: chart.id,
        title: chart.title,
        type: chart.type,
        dataset: chart.dataset,
      })) ?? [];
    return {
      errors,
      warnings: parsedSpecification.diagnostics
        .filter(item => item.severity === 'warning')
        .map(item => item.message),
      charts,
      title:
        parsedSpecification.document?.metadata.title ?? 'Untitled dashboard',
    };
  }, [parsedSpecification]);

  const updateDocument = useCallback(
    (update: (document: ScriptStudioDocument) => ScriptStudioDocument) => {
      if (parsedSpecification.document) {
        setScript(
          serializeScriptStudioYaml(update(parsedSpecification.document)),
        );
      }
    },
    [parsedSpecification.document],
  );

  const updateChart = useCallback(
    (
      chartId: string,
      field:
        | 'title'
        | 'type'
        | 'dataset'
        | 'timeColumn'
        | 'timeRange'
        | 'metrics'
        | 'dimensions',
      value: string,
    ) => {
      updateDocument(document => ({
        ...document,
        spec: {
          ...document.spec,
          charts: document.spec.charts.map(chart =>
            chart.id === chartId
              ? field === 'metrics' || field === 'dimensions'
                ? {
                    ...chart,
                    [field]: value
                      .split(',')
                      .map(item => item.trim())
                      .filter(Boolean),
                  }
                : { ...chart, [field]: value }
              : chart,
          ),
        },
      }));
    },
    [updateDocument],
  );

  const filteredDatasets = useMemo(() => {
    const query = datasetQuery.toLowerCase();
    return datasets.filter(dataset =>
      [dataset.table_name, dataset.schema, dataset.database?.database_name]
        .filter(Boolean)
        .some(value => String(value).toLowerCase().includes(query)),
    );
  }, [datasets, datasetQuery]);

  const insertDataset = useCallback((dataset: Dataset) => {
    setScript(current =>
      current.replace(
        /(name:\s*pod_metrics\s*\n\s*id:\s*)\d+/m,
        `$1${dataset.id}`,
      ),
    );
  }, []);

  const copyScript = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(script);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }, [script]);

  const panelStyle: React.CSSProperties = {
    background: 'var(--ant-color-bg-container, #fff)',
    border: '1px solid var(--ant-color-border, #d9d9d9)',
    borderRadius: 8,
    minWidth: 0,
  };
  const buttonStyle: React.CSSProperties = {
    border: '1px solid var(--ant-color-border, #d9d9d9)',
    borderRadius: 6,
    padding: '7px 12px',
    background: 'var(--ant-color-bg-container, #fff)',
    color: 'var(--ant-color-text, #222)',
    cursor: 'pointer',
  };

  return (
    <main style={{ padding: '24px 32px', color: 'var(--ant-color-text, #222)' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1.2, color: 'var(--ant-color-primary, #1677ff)', textTransform: 'uppercase' }}>Analytics authoring</div>
          <h1 style={{ margin: '6px 0', fontSize: 28 }}>Script Studio</h1>
          <p style={{ margin: 0, color: 'var(--ant-color-text-secondary, #777)' }}>Define charts and dashboards with a versioned, declarative YAML specification.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" style={buttonStyle} onClick={copyScript}>{copied ? 'Copied' : 'Copy YAML'}</button>
          <button type="button" style={{ ...buttonStyle, background: 'var(--ant-color-primary, #1677ff)', color: '#fff', borderColor: 'var(--ant-color-primary, #1677ff)' }} disabled title="Publishing is being implemented after preview and validation APIs are wired.">Publish (coming soon)</button>
        </div>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 0.8fr) minmax(420px, 1.7fr) minmax(280px, 1fr)', gap: 16, alignItems: 'start' }}>
        <aside style={{ ...panelStyle, padding: 16 }}>
          <h2 style={{ fontSize: 16, margin: '0 0 4px' }}>Dataset explorer</h2>
          <p style={{ fontSize: 12, color: 'var(--ant-color-text-secondary, #777)', margin: '0 0 12px' }}>Datasets visible to your Superset account.</p>
          <input aria-label="Search datasets" value={datasetQuery} onChange={event => setDatasetQuery(event.target.value)} placeholder="Search datasets…" style={{ boxSizing: 'border-box', width: '100%', padding: 9, border: '1px solid var(--ant-color-border, #d9d9d9)', borderRadius: 6, marginBottom: 12 }} />
          {datasetState === 'loading' && <p>Loading datasets…</p>}
          {datasetState === 'error' && <p role="status">Could not load datasets. Check your dataset permissions or API availability.</p>}
          {datasetState === 'ready' && filteredDatasets.length === 0 && <p>No matching datasets.</p>}
          <div style={{ maxHeight: 520, overflowY: 'auto' }}>
            {filteredDatasets.map(dataset => (
              <button key={dataset.id} type="button" onClick={() => insertDataset(dataset)} style={{ ...buttonStyle, width: '100%', textAlign: 'left', display: 'block', marginBottom: 8 }}>
                <strong style={{ display: 'block' }}>{dataset.table_name}</strong>
                <span style={{ fontSize: 11, color: 'var(--ant-color-text-secondary, #777)' }}>{dataset.database?.database_name ?? 'Database'}{dataset.schema ? ` · ${dataset.schema}` : ''} · ID {dataset.id}</span>
              </button>
            ))}
          </div>
        </aside>

        <section style={{ ...panelStyle, overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--ant-color-border, #eee)' }}>
            <strong>{editorMode === 'yaml' ? 'dashboard.yaml' : 'Visual editor'}</strong>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" style={{ ...buttonStyle, padding: '4px 9px', background: editorMode === 'yaml' ? 'var(--ant-color-primary-bg, #e6f4ff)' : 'transparent' }} onClick={() => setEditorMode('yaml')}>YAML</button>
              <button type="button" style={{ ...buttonStyle, padding: '4px 9px', background: editorMode === 'visual' ? 'var(--ant-color-primary-bg, #e6f4ff)' : 'transparent' }} onClick={() => setEditorMode('visual')} disabled={!parsedSpecification.document} title={!parsedSpecification.document ? 'Fix YAML errors before opening the visual editor' : undefined}>Visual</button>
            </div>
          </div>
          {editorMode === 'yaml' ? (
            <textarea aria-label="Dashboard YAML specification" spellCheck={false} value={script} onChange={event => setScript(event.target.value)} style={{ display: 'block', boxSizing: 'border-box', width: '100%', minHeight: 610, resize: 'vertical', border: 0, outline: 0, padding: 18, background: 'var(--ant-color-bg-elevated, #fafafa)', color: 'var(--ant-color-text, #222)', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13, lineHeight: 1.65, tabSize: 2 }} />
          ) : parsedSpecification.document ? (
            <div style={{ minHeight: 610, padding: 18, background: 'var(--ant-color-bg-elevated, #fafafa)' }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }} htmlFor="script-studio-dashboard-title">Dashboard title</label>
              <input id="script-studio-dashboard-title" value={parsedSpecification.document.metadata.title} onChange={event => updateDocument(document => ({ ...document, metadata: { ...document.metadata, title: event.target.value } }))} style={{ boxSizing: 'border-box', width: '100%', padding: 9, marginBottom: 18, border: '1px solid var(--ant-color-border, #d9d9d9)', borderRadius: 6, background: 'var(--ant-color-bg-container, #fff)', color: 'var(--ant-color-text, #222)' }} />
              <h3 style={{ fontSize: 14, margin: '0 0 12px' }}>Charts</h3>
              {parsedSpecification.document.spec.charts.map(chart => (
                <section key={chart.id} style={{ padding: 14, marginBottom: 12, border: '1px solid var(--ant-color-border, #d9d9d9)', borderRadius: 6, background: 'var(--ant-color-bg-container, #fff)' }}>
                  <div style={{ fontSize: 12, color: 'var(--ant-color-text-secondary, #777)', marginBottom: 10 }}>ID: {chart.id}</div>
                  <label htmlFor={`chart-title-${chart.id}`} style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Title</label>
                  <input id={`chart-title-${chart.id}`} aria-label={`Chart title ${chart.id}`} value={chart.title} onChange={event => updateChart(chart.id, 'title', event.target.value)} style={{ boxSizing: 'border-box', width: '100%', padding: 8, marginBottom: 10, border: '1px solid var(--ant-color-border, #d9d9d9)', borderRadius: 6, background: 'var(--ant-color-bg-container, #fff)', color: 'var(--ant-color-text, #222)' }} />
                  <label htmlFor={`chart-type-${chart.id}`} style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Visualization type</label>
                  <input id={`chart-type-${chart.id}`} aria-label={`Visualization type ${chart.id}`} value={chart.type} onChange={event => updateChart(chart.id, 'type', event.target.value)} style={{ boxSizing: 'border-box', width: '100%', padding: 8, marginBottom: 10, border: '1px solid var(--ant-color-border, #d9d9d9)', borderRadius: 6, background: 'var(--ant-color-bg-container, #fff)', color: 'var(--ant-color-text, #222)' }} />
                  <label htmlFor={`chart-dataset-${chart.id}`} style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Dataset reference</label>
                  <input id={`chart-dataset-${chart.id}`} aria-label={`Dataset reference ${chart.id}`} value={chart.dataset} onChange={event => updateChart(chart.id, 'dataset', event.target.value)} style={{ boxSizing: 'border-box', width: '100%', padding: 8, border: '1px solid var(--ant-color-border, #d9d9d9)', borderRadius: 6, background: 'var(--ant-color-bg-container, #fff)', color: 'var(--ant-color-text, #222)' }} />
                  <label htmlFor={`chart-time-column-${chart.id}`} style={{ display: 'block', fontSize: 12, fontWeight: 600, margin: '10px 0 5px' }}>Time column</label>
                  <input id={`chart-time-column-${chart.id}`} aria-label={`Time column ${chart.id}`} value={chart.timeColumn ?? ''} onChange={event => updateChart(chart.id, 'timeColumn', event.target.value)} style={{ boxSizing: 'border-box', width: '100%', padding: 8, border: '1px solid var(--ant-color-border, #d9d9d9)', borderRadius: 6, background: 'var(--ant-color-bg-container, #fff)', color: 'var(--ant-color-text, #222)' }} />
                  <label htmlFor={`chart-time-range-${chart.id}`} style={{ display: 'block', fontSize: 12, fontWeight: 600, margin: '10px 0 5px' }}>Time range</label>
                  <input id={`chart-time-range-${chart.id}`} aria-label={`Time range ${chart.id}`} value={chart.timeRange ?? ''} onChange={event => updateChart(chart.id, 'timeRange', event.target.value)} style={{ boxSizing: 'border-box', width: '100%', padding: 8, border: '1px solid var(--ant-color-border, #d9d9d9)', borderRadius: 6, background: 'var(--ant-color-bg-container, #fff)', color: 'var(--ant-color-text, #222)' }} />
                  <label htmlFor={`chart-metrics-${chart.id}`} style={{ display: 'block', fontSize: 12, fontWeight: 600, margin: '10px 0 5px' }}>Metrics (comma-separated)</label>
                  <input id={`chart-metrics-${chart.id}`} aria-label={`Metrics ${chart.id}`} value={(chart.metrics ?? []).join(', ')} onChange={event => updateChart(chart.id, 'metrics', event.target.value)} style={{ boxSizing: 'border-box', width: '100%', padding: 8, border: '1px solid var(--ant-color-border, #d9d9d9)', borderRadius: 6, background: 'var(--ant-color-bg-container, #fff)', color: 'var(--ant-color-text, #222)' }} />
                  <label htmlFor={`chart-dimensions-${chart.id}`} style={{ display: 'block', fontSize: 12, fontWeight: 600, margin: '10px 0 5px' }}>Dimensions (comma-separated)</label>
                  <input id={`chart-dimensions-${chart.id}`} aria-label={`Dimensions ${chart.id}`} value={(chart.dimensions ?? []).join(', ')} onChange={event => updateChart(chart.id, 'dimensions', event.target.value)} style={{ boxSizing: 'border-box', width: '100%', padding: 8, border: '1px solid var(--ant-color-border, #d9d9d9)', borderRadius: 6, background: 'var(--ant-color-bg-container, #fff)', color: 'var(--ant-color-text, #222)' }} />
                </section>
              ))}
            </div>
          ) : (
            <div role="status" style={{ padding: 18 }}>Correct YAML validation errors before editing visually.</div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 16px', borderTop: '1px solid var(--ant-color-border, #eee)', fontSize: 12, color: 'var(--ant-color-text-secondary, #777)' }}>
            <span>Declarative only · arbitrary code execution is not supported</span>
            <span>{script.split('\n').length} lines</span>
          </div>
        </section>

        <aside style={{ ...panelStyle, padding: 16 }}>
          <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--ant-color-border, #eee)', marginBottom: 14 }}>
            <button type="button" onClick={() => setActiveTab('preview')} style={{ ...buttonStyle, border: 0, borderBottom: activeTab === 'preview' ? '2px solid var(--ant-color-primary, #1677ff)' : '2px solid transparent', borderRadius: 0 }}>Preview</button>
            <button type="button" onClick={() => setActiveTab('validation')} style={{ ...buttonStyle, border: 0, borderBottom: activeTab === 'validation' ? '2px solid var(--ant-color-primary, #1677ff)' : '2px solid transparent', borderRadius: 0 }}>Validation</button>
          </div>
          {activeTab === 'validation' ? (
            <div>
              <h3 style={{ fontSize: 14 }}>Specification checks</h3>
              {validation.errors.map(error => <p key={error.message} role="alert" style={{ color: 'var(--ant-color-error, #cf1322)', fontSize: 12 }}>Error: {error.message}{error.location}</p>)}
              {validation.warnings.map(warning => <p key={warning} style={{ color: 'var(--ant-color-warning, #d48806)', fontSize: 12 }}>Warning: {warning}</p>)}
              {!validation.errors.length && !validation.warnings.length && <p style={{ color: 'var(--ant-color-success, #389e0d)' }}>Basic structure checks passed.</p>}
              <p style={{ fontSize: 11, color: 'var(--ant-color-text-secondary, #777)' }}>These are client-side structural checks. Server-side schema, dataset, column, and permission validation will run before publish.</p>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                <strong style={{ fontSize: 14 }}>Dashboard outline</strong>
                <span style={{ fontSize: 11, color: validation.errors.length ? 'var(--ant-color-error, #cf1322)' : 'var(--ant-color-success, #389e0d)' }}>{validation.errors.length ? 'Needs attention' : 'Structure valid'}</span>
              </div>
              <div style={{ padding: 12, background: 'var(--ant-color-bg-layout, #f5f5f5)', borderRadius: 6, marginBottom: 12 }}>
                <strong>{validation.title}</strong>
                <div style={{ fontSize: 11, color: 'var(--ant-color-text-secondary, #777)', marginTop: 4 }}>{validation.charts.length} chart definition(s)</div>
              </div>
              {validation.charts.map(chart => {
                const chartSpec = parsedSpecification.document?.spec.charts.find(
                  item => item.id === chart.id,
                );
                const dataset = parsedSpecification.document?.spec.datasets.find(
                  item => item.name === chart.dataset,
                );
                return (
                  <div key={chart.id} style={{ padding: 12, border: '1px solid var(--ant-color-border, #eee)', borderRadius: 6, marginBottom: 12 }}>
                    <strong style={{ display: 'block', fontSize: 13 }}>{chart.title}</strong>
                    <span style={{ display: 'block', fontSize: 11, color: 'var(--ant-color-text-secondary, #777)', marginTop: 4 }}>{chart.type}</span>
                    <span style={{ display: 'block', fontSize: 11, marginTop: 6 }}>Dataset: {chart.dataset}</span>
                  </div>
                );
              })}
              <p style={{ fontSize: 11, color: 'var(--ant-color-text-secondary, #777)', marginTop: 14 }}>Run a chart preview in the dashboard canvas below. Queries execute only when explicitly requested.</p>
            </div>
          )}
        </aside>
      </div>
      {parsedSpecification.document && !validation.errors.length && (
        <section style={{ ...panelStyle, marginTop: 20, padding: 16, overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <h2 style={{ fontSize: 16, margin: 0 }}>Dashboard preview</h2>
              <p style={{ fontSize: 12, color: 'var(--ant-color-text-secondary, #777)', margin: '4px 0 0' }}>Native Superset chart rendering · preview queries are manually triggered</p>
            </div>
            <strong style={{ fontSize: 13 }}>{parsedSpecification.document.metadata.title}</strong>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gridAutoRows: 'minmax(320px, auto)', gap: 16, minWidth: 960 }}>
              {parsedSpecification.document.spec.layout.map((item, index) => {
                const chart = parsedSpecification.document?.spec.charts.find(
                  candidate => candidate.id === item.chart,
                );
                const dataset = parsedSpecification.document?.spec.datasets.find(
                  candidate => candidate.name === chart?.dataset,
                );
                if (!chart || !dataset) {
                  return null;
                }
                return (
                  <article key={`${item.chart}-${index}`} style={{ gridColumn: `${item.column + 1} / span ${item.width}`, gridRow: item.row + 1, minWidth: 0, padding: 12, border: '1px solid var(--ant-color-border, #eee)', borderRadius: 8, background: 'var(--ant-color-bg-container, #fff)' }}>
                    <strong style={{ display: 'block', fontSize: 13 }}>{chart.title}</strong>
                    <span style={{ display: 'block', fontSize: 11, color: 'var(--ant-color-text-secondary, #777)', marginTop: 4 }}>{chart.type}</span>
                    <div style={{ marginTop: 12 }}>
                      <NativeChartPreview chart={chart} datasetId={dataset.id} />
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </main>
  );
};

export default Page;
