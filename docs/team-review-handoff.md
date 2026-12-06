# 編成・フレンド機能: ユーザー監修開始時点
2026-12-06 JST

## 検証対象
- Commit: 164670010240aec0580906f26f4aa1368d5fce0d
- GitHub Actions: https://github.com/mainnkrafuto-dev/nuvell-preview/actions/runs/47609056062
- Run #7: success (Chromium / WebKit, unit and persistence tests).
- Browser tests use synthetic character metadata and isolated local storage, not user data.

## 実装
- BOX / 図鑑 / わくわく / 編成 / アカウントの5タブ。
- 編成メモ、所持個体参照、各位置にフレンドを設定、実・枠数設定、並び替え、保存・復元。
- フレンドはBOXに登録せず、加撃計算に参加する固定メンバー。
- 編成と加撃計算の双方向連携。所持個体選択画面と実の種類・等級選択部品を再利用。
- teamPresets を既存の IndexedDB / Drive 保存経路に統合。

## 監修開始判定
合格した検証範囲について監修開始可能。全機能の網羅的保証や本番リリース承認ではない。
## 監修時の確認
- iPhone Safari実機での操作感、キーボード、長押し、モーダル、スクロール、表示密度。
- フレンド選択・実設定の操作導線、編成タブとわくわくタブの役割。
- Google Drive実アカウントでの保存・復元・競合・自動同期。実通信未検証のため、バックアップを先に確認すること。
- 実際のキャラクターデータの種族・撃種・戦型の正確性、全計算条件および既存機能の網羅的回帰は未保証。
- 本番とコレクターは今回変更しない。監修の指摘を反映し、最終回帰確認後に本番移行を別途判断する。
