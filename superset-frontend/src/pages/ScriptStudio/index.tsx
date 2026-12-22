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

const STARTER_SCRIPT = `version: 1
dashboard:
  title: Kubernetes Platform Overview
  description: Operational health at a glance

datasets:
  - name: pod_metrics
    id: 12

charts:
  - id: cpu-utilization
    title: CPU Utilization
    type: echarts_timeseries_line
    dataset: pod_metrics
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

  const validation = useMemo(() => {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!/^version:\s*1\s*$/m.test(script)) {
      errors.push('Add “version: 1” to identify the Script Studio format.');
    }
    if (!/^dashboard:\s*$/m.test(script)) {
      errors.push('A dashboard block is required.');
    }
    if (!/^charts:\s*$/m.test(script)) {
      errors.push('Add at least one chart under charts:.');
    }
    if (!/^\s+- id:\s*[\w-]+\s*$/m.test(script)) {
      errors.push('Each chart needs a stable id.');
    }
    if (/\b(python|javascript|exec|eval|__import__)\s*[:(]/i.test(script)) {
      errors.push('Executable code is not supported. Scripts must remain declarative YAML.');
    }
    if (!/^layout:\s*$/m.test(script)) {
      warnings.push('No layout block found. The dashboard will use Superset’s default layout.');
    }
    const chartMatches = [...script.matchAll(/^\s+- id:\s*([\w-]+)\s*$/gm)];
    const charts: ScriptChart[] = chartMatches.map((match, index) => {
      const start = match.index ?? 0;
      const end = chartMatches[index + 1]?.index ?? script.length;
      const block = script.slice(start, end);
      const value = (key: string) =>
        block.match(new RegExp(`^\\s*${key}:\\s*([^\\n#]+)`, 'm'))?.[1]?.trim() ?? '';
      return {
        id: match[1],
        title: value('title') || match[1],
        type: value('type') || 'chart type not set',
        dataset: value('dataset') || 'dataset not set',
      };
    });
    if (charts.length === 0 && !errors.length) {
      errors.push('Define at least one chart.');
    }
    return { errors, warnings, charts };
  }, [script]);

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
      current.replace('id: 12', `id: ${dataset.id}`),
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
            <strong>dashboard.yaml</strong>
            <span style={{ fontSize: 12, color: 'var(--ant-color-text-secondary, #777)' }}>YAML · v1</span>
          </div>
          <textarea aria-label="Dashboard YAML specification" spellCheck={false} value={script} onChange={event => setScript(event.target.value)} style={{ display: 'block', boxSizing: 'border-box', width: '100%', minHeight: 610, resize: 'vertical', border: 0, outline: 0, padding: 18, background: 'var(--ant-color-bg-elevated, #fafafa)', color: 'var(--ant-color-text, #222)', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13, lineHeight: 1.65, tabSize: 2 }} />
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
              {validation.errors.map(error => <p key={error} role="alert" style={{ color: 'var(--ant-color-error, #cf1322)', fontSize: 12 }}>Error: {error}</p>)}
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
                <strong>{script.match(/^\s*title:\s*(.+)$/m)?.[1]?.trim() ?? 'Untitled dashboard'}</strong>
                <div style={{ fontSize: 11, color: 'var(--ant-color-text-secondary, #777)', marginTop: 4 }}>{validation.charts.length} chart definition(s)</div>
              </div>
              {validation.charts.map(chart => (
                <div key={chart.id} style={{ padding: 12, border: '1px solid var(--ant-color-border, #eee)', borderRadius: 6, marginBottom: 8 }}>
                  <strong style={{ display: 'block', fontSize: 13 }}>{chart.title}</strong>
                  <span style={{ display: 'block', fontSize: 11, color: 'var(--ant-color-text-secondary, #777)', marginTop: 4 }}>{chart.type}</span>
                  <span style={{ display: 'block', fontSize: 11, marginTop: 6 }}>Dataset: {chart.dataset}</span>
                </div>
              ))}
              <p style={{ fontSize: 11, color: 'var(--ant-color-text-secondary, #777)', marginTop: 14 }}>This is a specification preview, not a rendered chart. Live chart previews will use Superset’s existing chart preview service.</p>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
};

export default Page;
