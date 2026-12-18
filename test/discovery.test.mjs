import assert from 'node:assert/strict';
import test from 'node:test';
import { coverFor, groupsFor, relatedProjects } from '../lib/discovery.mjs';

function project(id, topics, description = '') {
  return { id, topics, description, sourceIndex: id, name: 'project-' + id, language: 'Rust' };
}

test('collections overlap, match Chinese descriptions and do not infer purpose from language alone', () => {
  assert.deepEqual(groupsFor(project(1, ['ai-agents', 'component-library'], 'UI components')), ['ai', 'design']);
  assert.deepEqual(groupsFor(project(2, [], '数据库管理工具')), ['data']);
  assert.deepEqual(groupsFor(project(3, ['ai-assisted-development'], 'Fast network services')), ['infra']);
  assert.deepEqual(groupsFor(project(4, [], 'Plain text')), []);
});

test('related projects prioritize actual shared topics and explain broader matches', () => {
  const source = project(1, ['sql', 'sqlite']);
  const items = [source, project(2, []), project(3, ['database']), project(4, ['sqlite']),
    project(5, ['sql', 'sqlite']), project(6, ['data-analysis'])];
  const recommendations = relatedProjects(source, items);
  assert.deepEqual(recommendations.map(({ item, reason }) => [item.id, reason]),
    [[5, 'sql · sqlite'], [4, 'sqlite'], [3, 'SQL databases']]);
  assert.deepEqual(relatedProjects(items[1], items), []);
  assert.deepEqual(items.map(item => item.id), [1, 2, 3, 4, 5, 6]);
});

test('cover choice stays stable after sorting and reserves custom marks for their projects', () => {
  const item = project(202, ['sql']);
  assert.equal(coverFor(item), coverFor({ ...item, sourceIndex: 0 }));
  assert.equal(coverFor({ ...item, fullName: 'tursodatabase/turso' }), 'terrain bull');
  assert.doesNotMatch(coverFor(item), /bull|cloud/);
});

test('generic tags cannot fill the recommendation list', () => {
  const current = project(1, ['free', 'open-source', 'react', 'ui-components']);
  const unrelated = project(2, ['free', 'open-source', 'react']);
  const match = project(3, ['ui-components']);
  const results = relatedProjects(current, [current, unrelated, match]);
  assert.deepEqual(results.map(r => r.item.id), [3]);
  assert.equal(results[0].reason, 'ui-components');
});
