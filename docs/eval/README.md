# 小さな評価セット（`docs/eval/`）

Phase 1 向けの**固定問題集**。最近つまずいた裁定を中心に、正答の要約と必須出典を先に決めておく。

ここにある問題は、すべて**開発用**（既知の誤答の再発防止）。この問題を見ながら実装を直してきたため、初めて見る質問への正答率は測れない。ホールドアウトはリポジトリに置かない（[ADR 0001](../adr/0001-separate-holdout-evaluation.md)）。

採点ルールの正本は [`../evaluation.md`](../evaluation.md)。

## いま入っているケース

| id | set | 狙い |
|----|-----|------|
| `mana-payment-001` | B | 多色マナ支払い（112.2a） |
| `mana-payment-002-daishugo` | B | 代替コスト vs 通常支払い |
| `perspective-fairy-mekakushi-001` | A | 同期の妖精 × メカくし（視点） |
| `perspective-fairy-trap-001` | A | 妖精 × トラップ OR 選択（45555） |
| `evolution-first-attack-redzone-f-001` | A | 侵略後も同一／最初の攻撃（42363） |
| `evolution-justdiver-mach-001` | A | 継続的効果 vs 常在型 |
| `swap-charisma-not-blocker-001` | B | 破壊→マナ ≠ 入れ替え阻害 |
| `replacement-break-saint-castle-001` | A | 置換ブレイク → 手札（48504） |
| `scope-final-revolution-unused-001` | A | 前提を疑わない：革命チェンジ済み（39958） |
| `scope-final-revolution-extreme-001` | A | 前提を疑わない：革命チェンジ済み（49841） |
| `scope-evolved-mach-fighter-001` | A | 前提を疑わない：進化済み（44096） |
| `scope-invasion-power-attacker-001` | A | 使えるかを確かめる：侵略（45896） |
| `scope-attack-chance-after-invasion-001` | A | 使えるかを確かめる：アタック・チャンス（42644） |
| `scope-ninja-strike-attacker-gone-001` | A | 使えるかを確かめる：ニンジャ・ストライク（41282） |

## ケースの書き方

`evaluation.md` の JSON の形で書く。`conclusion_summary` は自動採点の模範解答にもなるので、質問への答えと、その決め手になる理由の両方を書く。

本番の画面では、ユーザーが質問に関係するカードを選んでから送る。評価も同じ経路にするため、どの問題にも次を必ず書く。

- `confirmed_cards`: 選ぶカードの `card_id` と、質問文での表記（`mention`）。特定のカードがなければ `[]`

カード名の推定はこの評価では動かない。推定の確認は `web/scripts/smoke/` の `smoke-card-resolve-*.ts` で行う。

公式Q&Aを元にした問題には、次も書く。

- `source_qa_ids`: 元の記事と、ほぼ同じ質問の記事のID。`--hide-source` のときに外す。参考になる程度の類似記事は入れない

## 実行

```bash
cd web
npx tsx scripts/run-eval.ts              # 一覧のみ
npx tsx scripts/run-eval.ts --full       # 全件 runJudge（APIキー必要・時間かかる）
npx tsx scripts/run-eval.ts --full --id=replacement-break-saint-castle-001
npx tsx scripts/run-eval.ts --full --hide-source   # 元の記事を見せずに解かせる
npx tsx scripts/run-eval.ts --full --times=3 --id=a,b # 指定した問題を3回ずつ解かせる
npx tsx scripts/run-eval.ts --full --thinking      # 答える前に考えさせる
```

`--hide-source` は `source_qa_ids` のある問題だけを実行し、その記事を検索結果から外す。外した記事は必須出典から除き、引用していれば不合格にする。

回答は毎回少し変わるので、答えが割れる問題は `--times` で複数回解かせる。回答と採点は `temp/eval-runs/` にJSONで残る。

`--full` の自動採点は**補助**。最終の正誤は人手（結論一致・捏造なし）。結果は次の2つに分けて出る。

- 結論の一致: LLMが、回答の結論を `conclusion_summary` と比べた結果。結論を出していない回答は不一致にする
- 出典と確信度も含めた合格: 結論の一致に加えて、必須の出典と確信度も満たした数

## 足し方

1. 誤答・あやしい回答が出たら `docs/eval/<id>.json` を1件追加
2. LLMに頼らない部分の誤りなら、単体テストも足す
3. たまに `--full` で通し、落ちたものを直す
