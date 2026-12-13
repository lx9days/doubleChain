'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {inferProvinces} = require('../../scripts/build-science-provinces.cjs');

test('province evidence requires a Chinese address and exact place fields',()=>{
  assert.deepEqual(inferProvinces('Shanghai University, Shenzhen 518000, China'),['广东省']);
  assert.deepEqual(inferProvinces('Beijing University, China'),[]);
  assert.deepEqual(inferProvinces('School, Wuhan, UK'),[]);
  assert.deepEqual(inferProvinces('School, Suzhou, China'),[]);
  assert.deepEqual(inferProvinces('School, Beijing, P.R. China'),['北京市']);
  assert.deepEqual(inferProvinces('School, Shenzhen, Zhejiang Province, China'),['广东省','浙江省']);
});

test('published province data contains only OpenAlex IDs and province names',()=>{
  const names = new Set(require('./china-provinces.json').features.map(f=>f.properties.name).filter(Boolean));
  const entries = Object.entries(require('./science-provinces.json'));
  assert.ok(entries.length);
  for (const [id,name] of entries) {
    assert.match(id,/^https:\/\/openalex\.org\/I\d+$/);
    assert.ok(names.has(name));
  }
});
