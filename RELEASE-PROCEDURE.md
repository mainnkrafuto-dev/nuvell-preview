# nuvell 移植手順（承認待ち）
本番 main は未変更。UI/UX 大規模監修・改修は別工程。ユーザーの明示承認まで公開しない。
## 対象
index.html, individuals.js, storage-idb.js, storage-migration.js, storage-queue.js, storage-startup.js, storage-box-delta.js, storage-fruit-delta.js, storage-undo-delta.js, storage-recovery.js, team-attack.js, team-attack-worker.js, catalog/fruits.json の13ファイル。既存カタログは本番のものを維持。rebuilt.json は既存の任意参照（404をnullに変換）。
## 承認後
1. 本番 main の最新コミット・差分を再確認。別ブランチへ13ファイルのみ配置し、既存カタログ・公開設定を維持。必要な場合は最新UI改修を取り込んで再検証する。
2. 本番旧版で端末とDriveの状態を確認し、同期済みであることを確認。旧タブを閉じる。端末保存の旧キーを消さない。
3. 本番用ブランチをレビューし、一括で公開。初回起動時は旧保存を保持してIndexedDBへ移行、読戻し照合後に有効化。Drive自動同期は初期オフ。
4. 所持数、アカウント、再起動、実編集、編成、同期を順に確認。確認まではDrive上書きを急がない。
## 障害時
- 同期を停止し、ページを閉じ、localStorage/IndexedDB/Driveを消去しない。旧版タブからの書込みも禁止。
- 新版で変更がない場合に限り、旧公開コミットへの復帰を検討。旧localStorageは残っている。
- 新版で変更済みの場合、旧版へ単純に戻すと変更や実データが失われる可能性がある。新版IndexedDBとDriveを保持し、修正版による前進復旧を優先する。旧版はschema3を読めないため、旧版でクラウド同期しない。必要なら明示承認の下で別途エクスポート・復旧処理を作成する。
## 検証の限界
本番実データ未検証。UI/UX未承認。追加修正後の実機再検証が必要。複数端末同時書込みの完全な原子性は未保証。探索は時間制限付きで大域最適を保証しない。
