import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSongList, decodeEntities } from '../src/usdb.js';

// Shaped like a row of USDB's song list (see usdb_syncer's SONG_LIST_ROW_REGEX).
const ROW = `<tr class="list_tr1"  data-songid="12345" data-lastchange="1700000000" onmouseover="x">
<td onclick="show_detail(12345)"><audio><source src="data/sample.mp3"></audio></td><td onclick="show_detail(12345)"><img src="data/cover/12345.jpg" width="40"></td><td onclick="show_detail(12345)">Some Artist &amp; Friends</td>
<td onclick="show_detail(12345)"><a href="?link=detail&id=12345">Let It Go</td>
<td onclick="show_detail(12345)">Pop</td>
<td onclick="show_detail(12345)">2013</td>
<td onclick="show_detail(12345)">[SC]</td>
<td onclick="show_detail(12345)">Yes</td>
<td onclick="show_detail(12345)">English</td>
<td onclick="show_detail(12345)">someone</td>
<td onclick="show_detail(12345)"><img src="images/star.png"><img src="images/star.png"><img src="images/half_star.png"></td>
<td onclick="show_detail(12345)">4321</td>
</tr>`;

test('parses song list rows', () => {
  const hits = parseSongList(`<table>${ROW}${ROW.replace(/12345/g, '777')}</table>`);
  assert.equal(hits.length, 2);
  assert.deepEqual(hits[0], { id: '12345', artist: 'Some Artist & Friends', title: 'Let It Go', detail: 'English · ★★★ · 4321 views · golden notes' });
  assert.equal(hits[1].id, '777');
});

test('decodes entities', () => {
  assert.equal(decodeEntities('Caf&#233; &quot;x&quot; &amp;&lt;'), 'Café "x" &<');
});
