import { mizoLyrics } from './mizo-lyrics.js';

const page = (heading: string, body: string, description = '') =>
  `<head><meta name="description" content="${description}"></head>
   <h3 class="panel-title">\n  ${heading}  </h3>
   <div class="panel-body">\n<div class="col-12">\n   ${body}</div><div>Share</div></div>`;

describe('mizoLyrics', () => {
  it('reads the known name, people, key and a tab-indented chorus', () => {
    const song = mizoLyrics.parse(
      page(
        '<b>One two </b><br /><i>Phuahtu: <a href="#">A. Writer</a></i><br /><i>Satu(te): Cat, Dan</i><br /><i> KHB 5. Doh is E♭</i>',
        '<h4>SING IT ISU</h4>One,\n<br>two\n<br>\n<br>\tSing\n<br>\tit\n<br>\n<br>Three\n<br><br>',
        'One two (Sing it Isu)',
      ),
    );
    expect(song).toEqual({
      title: 'Sing it Isu',
      artist: 'Cat, Dan',
      writers: [{ name: 'A Writer', role: 'words_and_music' }],
      key: 'Eb',
      theme: null,
      chart: `{start_of_verse: Verse 1}
One,
two
{end_of_verse}

{start_of_chorus}
Sing
it
{end_of_chorus}

{start_of_verse: Verse 2}
Three
{end_of_verse}
`,
    });
  });

  it('reads numbered verses, italics left open across lines, and skips a hymnbook heading', () => {
    const song = mizoLyrics.parse(
      page(
        '<b>One</b>',
        `<div>158. KOI HI S.S. 389</div><div>Doh is D.</div><div><br></div>
         <div>1. One</div><div>two</div><div>2. Three</div><div><br></div>
         <div><i><b>Sing</div><div>it</b></i></div><div><br></div><div>3.Four</div>`,
      ),
    );
    expect(song).toMatchObject({ title: 'One', artist: null, key: null });
    expect(song!.chart.replace(/\{end_of_\w+\}\n/g, '').trim()).toBe(
      `{start_of_verse: Verse 1}
One
two

{start_of_verse: Verse 2}
Three

{start_of_chorus}
Sing
it

{start_of_verse: Verse 3}
Four`,
    );
  });

  it('writes capitals and initials the usual way', () => {
    const song = mizoLyrics.parse(
      page(
        '<b>One</b><br /><i>Phuahtu: Rev.J.H. Lorrain, H.O.M</i>',
        '<h4>SING IT</h4><div>SING IT, SING</div><div>303</div><br><div>One</div>',
      ),
    );
    expect(song!.title).toBe('Sing it');
    expect(song!.chart).not.toContain('303');
    expect(song!.writers.map((w) => w.name)).toEqual([
      'Rev. JH Lorrain',
      'H.O.M',
    ]);
  });

  it('knows song pages, and finds no song on others', () => {
    const at = (path: string) =>
      mizoLyrics.isSongPage(new URL(`https://mizolyrics.com${path}`));
    expect(at('/lyrics/inpui/view/1:217:a-song')).toBe(true);
    expect(at('/phuahtu/inpui/view/4:a.writer')).toBe(false);
    expect(mizoLyrics.parse('<p>Not found</p>')).toBeNull();
  });
});
