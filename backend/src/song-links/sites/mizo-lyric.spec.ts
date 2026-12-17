import { mizoLyric } from './mizo-lyric.js';

const page = (body: string, tag = 'Gospel') =>
  `<h1 class='post-title entry-title'>\nA test\nsong\n</h1>
   <div class='post-body entry-content'>${body}</div><a rel='tag'>${tag}</a>`;

describe('mizoLyric', () => {
  it('reads credits, verses and an italic chorus', () => {
    const song = mizoLyric.parse(
      page(`<div><i><b>Phuahtu: Ann (L) &amp; Ben<br />Satu: Cat, Dan,</b></i><br />
        <br />One,<br />\ntwo [x]<br /><br /><i>Sing<br />it</i><br /><br />Three<br /></div>
        <iframe src="x"></iframe>`),
    );
    expect(song).toEqual({
      title: 'A test song',
      artist: 'Cat, Dan',
      key: null,
      theme: 'christian',
      writers: [
        { name: 'Ann', role: 'words_and_music' },
        { name: 'Ben', role: 'words_and_music' },
      ],
      chart: `{start_of_verse: Verse 1}
One,
two (x)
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

  it('reads the one-div-per-line layout and separate words and tune', () => {
    const song = mizoLyric.parse(
      page(
        `<div>Phuahtu: Ann</div><div>Thluk siamtu: Ben</div><div><br /></div>
         <div>One</div><div>two</div><div><br /></div><div>Three</div>`,
        'Other',
      ),
    );
    expect(song).toMatchObject({
      artist: null,
      theme: null,
      writers: [
        { name: 'Ann', role: 'words' },
        { name: 'Ben', role: 'music' },
      ],
    });
    expect(song!.chart.match(/start_of_verse/g)).toHaveLength(2);
  });

  it('finds no song without lyrics', () => {
    expect(mizoLyric.parse(page('Satu: Cat'))).toBeNull();
    expect(mizoLyric.parse('<p>Hello</p>')).toBeNull();
  });
});
