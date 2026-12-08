# 監修済みUIの保護規約・BOX／図鑑詳細の確定仕様

基準コミット: 75a3069e86f4f9de634dd6055016e054761118f4 (index.html)。2026-12-08の指摘により、BOXの既存仕様を原本として扱う。新画面を原本に合わせるのであり、原本を新画面に合わせて変更してはならない。

## 変更禁止
- ユーザーが監修済みの見た目、寸法、余白、配色、文字、表示順、スクロール位置、アニメーション、タップ、長押し、再長押し、検索復元、登録・完了操作、保存動作を無断で変更しない。
- 共通化は既存の監修済み部品を抽出して他の画面に適用すること。抽出前後で原本のDOM、CSS、挙動が等価でなければ不可。新規部品で原本を置換しない。
- 指示のない画面への副作用を禁止する。グローバルCSS・イベント・共有モジュールの変更は全利用画面の差分確認を必須とする。
- 過去の仕様書に記述がないことは変更許可ではない。実装と過去の承認を原本として照合する。判断不能な点は現状維持。
- 本番・テスターの保存領域を分離し、所持個体、実、目標、タグ、アカウント、編成、同期を破壊しない。本番公開は別途承認まで保留。

## BOX／図鑑詳細の確定表示
- 選択キャラの行に対応するインライン詳細。既存の展開・収納、行位置、スクロール処理を維持する。
- 上段はキャラ名／進化形態／No.の等幅3列。中央揃え、区切り線、名前太字。
- 次段は種族／戦型／撃種（この順番）、左揃え、13px、右端にレアリティの星。戦型の型表記は既存ロジックのまま。
- 所持数は全アカウントを2列で表示、アカ名12px、数21px、体10px。既存背景・枠・余白を保持。
- BOXで該当個体がある場合のみ、既存の実登録数ボタンを表示し、わくわくタブへ遷移。
- 性能詳細（SS等）の追加は保留。勝手に追加しない。
- 以下は原本のレンダラー。復元やレビューでは文字単位で比較する。

```js
function detail(c){let d=document.createElement('div');d.className='detail';let inner=document.createElement('div');let heading=document.createElement('p');heading.className='detailheading';for(const t of [c.name||'不明',c.formation||'不明','No.'+c.dexNo]){let span=document.createElement('span');span.textContent=t;heading.append(span)}inner.append(heading);let traits=document.createElement('p');traits.className='detailtraits';let bt=c.battleType||'不明';if(['砲撃','バランス','スピード','パワー'].includes(bt))bt+='型';traits.textContent=[c.race||'不明',bt,c.shot||'不明'].join(' / ');const stars=document.createElement('span');stars.className='rarityStars';const rarity=Number(c.rarity);stars.textContent=Number.isInteger(rarity)&&rarity>=1&&rarity<=6?'★'.repeat(rarity):'';traits.append(stars);inner.append(traits);let list=document.createElement('div');list.className='detailaccounts';accounts.slice(1).forEach((a,j)=>{let cell=document.createElement('div');cell.className='detailaccount';let name=document.createElement('span');name.textContent=a;let n=document.createElement('strong');n.textContent=count(c.dexNo,j+1);let unit=document.createElement('small');unit.textContent='体';n.append(unit);cell.append(name,n);list.append(cell)});inner.append(list);if(boxMode){const xs=Object.values(individuals).filter(x=>x.dexNo===Number(c.dexNo)&&(!account||x.accountId===accountIds[account]));if(xs.length){const b=document.createElement('button');b.textContent='わくわくの実 · '+xs.filter(x=>x.fruits?.some(Boolean)).length+'/'+xs.length+'体登録';b.className='fruitBoxLink';b.onclick=()=>{fruitMode='character';fruitAccount=accountIds[account];fruitQuery=String(c.dexNo);fruitFocus=Number(c.dexNo);showPage('fruit')};inner.append(b)}}d.append(inner);return d}
```

## 全画面の共通仕様
- BOX原本の見出し順、レアリティ位置、文字サイズ階層を、わくわく・加撃・編成・選択シートに適用する。個体アカ名は対応色。BOX原本は変更しない。
- 実は左揃え、等級右揃え。等級EL/L/M/特級/1L/1M/1/2L/2M/2の順。同等級は孤高、同族、撃種、戦型、その他（既存order）。保存順を変えず表示のみ。
- 登録済みカード外寸、画像、実の枠は変更禁止。5列の実名は改行せず個別に調整し、一覧全体を最小文字に揃えない。L/ELのサイズ保持、特級は小型縦書き。
- 長押し詳細はインライン、同一キャラ再長押しで閉じる、別キャラで切替。画像ネイティブポップアップは防止。スクロールを阻害しない。
- シートのつまみドラッグ、閉じる操作、選択UI、検索・絞り込みは既存原本に合わせる。4/5列の横スクロール禁止。
- 加撃計算の編成カードは枠あり、種族情報と実が重ならない。アイコン側タップはキャラ選択、実側タップは仮編集。登録エディターを流用。
- 探索条件は右端の▼/▲、絵文字なし、十分な入力幅。目標0はプレースホルダー。孤高回避、新規4枠回避、EL最小化の順。既存4枠は許容。
- 編成メモは実の常時表示、詳細の再長押し閉じ、アカ色、クエスト・紋章、長押しスライド入れ替え。
- 既存の詳細表示に関する監修内容を追加で発見した場合、この文書に追記する。未確認の仕様を確定済みと捏造しない。

## リリースゲート
変更前に対象画面と原本を明示。監修済みDOM/CSS/操作を回帰テストで保護し、原本の差分があれば明示承認なしに公開しない。構文テストのみでUI確認完了と扱わない。公開済みページのバージョン確認と実機確認を区別する。

## 編成UI追加監修（2026-12-08）
- 一覧にボスアイコン、守護獣名と少し大きい守護獣アイコン。キャラクター枠の外寸規則は維持し、一覧の実の間隔を詰め、実名と実画像を他画面に合わせる。
- 紋章選択は横スクロール禁止、4枠の選択数を4本のゲージと選択済み一覧で表示。設定の紋章ボタンは大きくする。詳細は紋章だけ読みやすい表示に変更し、それ以外を維持。
- 編成モンスポットはON/OFFを独立させ、初回はON・王者。既存編成は保存値、新規は直前に保存した設定を引き継ぐ。OFFでも最後の属性を保持する。記憶は端末ローカルの設定（ゲストでは永続化しない）。

- 編成一覧の「枠サイズ維持」はキャラクター枠のみでなく、編成カード全体の外寸。ボスアイコンは編成名・クエスト名の2行分を使って左端、守護獣アイコンと同じ40px。開閉矢印は編成名と同じ行に置き、追加の行を作らない。従来カードの高さを超えないことを旧DOM比較で検証する。

- 守護獣選択はタップのみで編成編集へ即時反映・シートを閉じる。適用ボタン不要。解除も即時、閉じる・スワイプは変更なし。編成自体の保存操作は維持。共通シートの実体ハンドルがある場合、旧疑似要素のつまみは表示しない。

- 加撃計算のモンスポット詳細・探索条件の開閉記号は文字のすぐ右（6px間隔）に置き、右端には寄せない。BOXのガチャ絞り込みと同じ角丸枠付きの▽／△。矢印のCSSを重複させず、閉時▽・開時△、変形なし。BOX原本には変更を加えない。
