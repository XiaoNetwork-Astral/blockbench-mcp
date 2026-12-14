const en: Record<string, string> = {
  // Audit panel
  "mcp.audit.panel_name": "MCP Operation History",
  'mcp.audit.show_panel': 'Blockbench MCP: Show Operation History',
  'mcp.audit.show_panel_description': 'View and restore MCP operation history',
  'mcp.audit.open_project_title': 'Open a project first',
  'mcp.audit.open_project_message':
    'Open or create a Blockbench project first.',
  'mcp.audit.search_placeholder': 'Search MCP operations...',
  'mcp.audit.refresh': 'Refresh',
  'mcp.audit.settings': 'Plugin settings',
  'mcp.audit.hide': 'Hide panel',
  'mcp.audit.model': 'Model',
  'mcp.audit.current_model': 'Current model',
  "mcp.audit.current_model_named": "%0 (Current model)",
  'mcp.audit.all_models_search': 'All models (search only)',
  'mcp.audit.all_models_readonly': 'Choose one model before restoring history.',
  'mcp.audit.untitled': 'Untitled',
  'mcp.audit.status_running': 'Running',
  'mcp.audit.status_success': 'Succeeded',
  'mcp.audit.status_error': 'Failed',
  'mcp.audit.timeline_current': 'Current model state',
  'mcp.audit.timeline_undone': 'Undone operation',
  'mcp.audit.tool': 'Tool',
  'mcp.audit.all_tools': 'All tools',
  'mcp.audit.loading': 'Loading operations...',
  'mcp.audit.no_operations': 'No matching operations for this model.',
  'mcp.audit.running': 'running',
  'mcp.audit.started': 'Started',
  'mcp.audit.details_unavailable': 'Details are no longer available.',
  "mcp.audit.restore_before": "Undo to here",
  "mcp.audit.restore_after": "Redo to here",
  'mcp.audit.restore_before_help': 'Restore the state before this operation',
  'mcp.audit.restore_after_help': 'Restore the state after this operation',
  'mcp.audit.show_raw_data': 'Show raw data',
  'mcp.audit.loading_raw_data': 'Loading raw data...',
  'mcp.audit.raw_data_title': 'Raw operation data',
  'mcp.audit.raw_data_note': 'Sensitive values are redacted.',
  'mcp.audit.already_at_state': 'This model is already at that state',
  'mcp.audit.restored_steps': '%0: restored across %1 history steps',
  'mcp.audit.confirm_title': 'Cross manual edits?',
  'mcp.audit.confirm_cross_manual':
    'Moving model “%1” to this state crosses %0 manual or unknown edits:',
  'mcp.audit.confirm_cross_manual_tail':
    'This also affects those edits. Continue?',
  'mcp.audit.more_edits': '…and %0 more edits',
  'mcp.audit.continue': 'Continue',
  'mcp.audit.ok': 'OK',
  'mcp.audit.restore_failed': 'Unable to restore model history',
  'mcp.audit.clear_title': 'Clear operation records',
  'mcp.audit.clear_message':
    'Delete operation records? Models and Undo history are unchanged.',
  'mcp.audit.clear': 'Clear records',
  'mcp.audit.previous_page': 'Previous page',
  'mcp.audit.next_page': 'Next page',
  'mcp.audit.page': 'Page %0',
  'mcp.audit.per_page': 'Per page',

  // Status bar
  'mcp.status.server': 'MCP Server',

  // Server controls
  'mcp.server_controls.start': 'Blockbench MCP: Start Server',
  'mcp.server_controls.start_desc': 'Start the MCP server',
  'mcp.server_controls.stop': 'Blockbench MCP: Stop Server',
  'mcp.server_controls.stop_desc': 'Stop the MCP server and disconnect clients',
  'mcp.server_controls.show_status': 'Blockbench MCP: Show Server Status',
  'mcp.server_controls.show_status_desc': 'Show server status and connections',
  'mcp.server_controls.status_title': 'Blockbench MCP Server',
  'mcp.server_controls.status_state': 'State',
  'mcp.server_controls.status_address': 'Address',
  'mcp.server_controls.status_authentication': 'Bearer authentication',
  'mcp.server_controls.state_stopped': 'Stopped',
  'mcp.server_controls.state_starting': 'Starting',
  'mcp.server_controls.state_running': 'Running',
  'mcp.server_controls.state_stopping': 'Stopping',
  'mcp.server_controls.authentication_enabled': 'Enabled',
  'mcp.server_controls.authentication_disabled': 'Disabled',
  'mcp.server_controls.starting': 'Starting MCP server…',
  'mcp.server_controls.started': 'MCP server started: %0',
  'mcp.server_controls.stopped': 'MCP server stopped',
  'mcp.server_controls.already_running': 'MCP server is already running',
  'mcp.server_controls.already_stopped': 'MCP server is already stopped',
  'mcp.server_controls.network_unavailable':
    'Network permission is unavailable; the MCP server cannot start',
  'mcp.server_controls.error_title': 'Unable to control the MCP server',

  // Settings
  'mcp.settings.category_name': 'Blockbench MCP',
  'mcp.settings.plugin_workspace_name': 'Plugin Workspace',
  'mcp.settings.plugin_workspace_desc':
    'Folder used by optional workspace integrations.',
  'mcp.settings.plugin_workspace_browse_name': 'Choose Plugin Workspace',
  'mcp.settings.plugin_workspace_browse_desc':
    'Choose the folder used by optional integrations',
  'mcp.settings.plugin_workspace_picker_title': 'Choose the plugin workspace',
  'mcp.settings.bind_host_name': 'Listen Address',
  'mcp.settings.bind_host_desc': 'Address without a scheme or port.',
  'mcp.settings.bind_host_warning_title':
    'MCP server may be reachable from the network',
  'mcp.settings.bind_host_warning_message':
    '%0 is network-reachable. Keep the token private.',
  'mcp.settings.bind_host_without_auth_warning_message':
    '%0 is network-reachable without authentication.',
  'mcp.settings.bind_host_active_warning':
    'The MCP server is listening on non-loopback address %0',
  'mcp.settings.auth_disabled_active_warning':
    'Bearer authentication is off; keep the server local',
  'mcp.settings.auth_disabled_network_active_warning':
    'Warning: %0 is reachable without authentication',
  'mcp.settings.port_name': 'Server Port',
  'mcp.settings.port_desc': 'TCP port used by the MCP server.',
  'mcp.settings.endpoint_name': 'Server Endpoint',
  'mcp.settings.endpoint_desc': 'HTTP path used by MCP clients.',
  'mcp.settings.auth_enabled_name': 'Enable MCP Bearer Authentication',
  'mcp.settings.auth_enabled_desc':
    'Require MCP clients to send the configured Bearer token.',
  'mcp.settings.auth_token_name': 'MCP Bearer Token',
  'mcp.settings.auth_token_desc': 'Token required by MCP clients.',
  'mcp.settings.auth_disabled_inline_warning':
    'Bearer authentication is off. MCP requests do not require a token.',
  'mcp.settings.regenerate_token_name': 'Regenerate MCP Token',
  'mcp.settings.regenerate_token_desc':
    'Replace the token, then reconnect clients.',
  'mcp.settings.token_regenerated': 'New MCP token saved; reconnect clients',
  'mcp.settings.audit_retention_name': 'Operation History Retention',
  'mcp.settings.audit_retention_desc': 'Maximum local records (up to %0).',
  'mcp.settings.audit_page_size_name': 'Default Operations Per Page',
  'mcp.settings.audit_page_size_desc': 'Default rows per page.',
  'mcp.settings.audit_page_size_option': '%0 operations',
  'mcp.settings.audit_scope_name': 'Default History Model Scope',
  'mcp.settings.audit_scope_desc': 'Current model or all-model search.',
  'mcp.settings.audit_scope_current': 'Current model',
  'mcp.settings.audit_scope_all': 'All models (search only)',

  'mcp.project.read_only': 'Project is read-only',
  'mcp.project.state_read_only': 'Read-only',
  'mcp.project.state_writable': 'Writable',
  'mcp.project.make_read_only': 'Make project read-only',
  'mcp.project.make_writable': 'Make project writable',
  'mcp.project.save_blocked': 'Read-only project cannot be saved',

  'mcp.dialog.cancel': 'Cancel',
  'mcp.dialog.close': 'Close',
};

// German translations
const de: Record<string, string> = {
  // Audit panel
  'mcp.audit.panel_name': 'MCP-Vorgangsverlauf',
  'mcp.audit.show_panel': 'Blockbench MCP: Vorgangsverlauf anzeigen',
  'mcp.audit.show_panel_description':
    'MCP-Vorgänge anzeigen und Modellzustände wiederherstellen',
  'mcp.audit.open_project_title': 'Zuerst ein Projekt öffnen',
  'mcp.audit.open_project_message':
    'Öffnen oder erstellen Sie zuerst ein Blockbench-Projekt.',
  'mcp.audit.search_placeholder': 'MCP-Vorgänge suchen...',
  'mcp.audit.refresh': 'Aktualisieren',
  'mcp.audit.settings': 'Plugin-Einstellungen',
  'mcp.audit.hide': 'Panel ausblenden',
  'mcp.audit.model': 'Modell',
  'mcp.audit.current_model': 'Aktuelles Modell',
  'mcp.audit.current_model_named': '%0 (Aktuelles Modell)',
  'mcp.audit.all_models_search': 'Alle Modelle (nur Suche)',
  'mcp.audit.all_models_readonly':
    'Wählen Sie zum Wiederherstellen ein einzelnes Modell.',
  'mcp.audit.untitled': 'Unbenannt',
  'mcp.audit.status_running': 'Läuft',
  'mcp.audit.status_success': 'Erfolgreich',
  'mcp.audit.status_error': 'Fehlgeschlagen',
  'mcp.audit.timeline_current': 'Aktueller Modellzustand',
  'mcp.audit.timeline_undone': 'Rückgängig gemachter Vorgang',
  'mcp.audit.tool': 'Werkzeug',
  'mcp.audit.all_tools': 'Alle Werkzeuge',
  'mcp.audit.loading': 'Vorgänge werden geladen...',
  'mcp.audit.no_operations': 'Keine passenden Vorgänge für dieses Modell.',
  'mcp.audit.running': 'läuft',
  'mcp.audit.started': 'Gestartet',
  'mcp.audit.details_unavailable': 'Details sind nicht mehr verfügbar.',
  'mcp.audit.restore_before': 'Bis hier rückgängig',
  'mcp.audit.restore_after': 'Bis hier wiederholen',
  'mcp.audit.restore_before_help':
    'Modellzustand vor diesem Vorgang wiederherstellen',
  'mcp.audit.restore_after_help':
    'Modellzustand nach diesem Vorgang wiederherstellen',
  'mcp.audit.show_raw_data': 'Rohdaten anzeigen',
  'mcp.audit.loading_raw_data': 'Rohdaten werden geladen...',
  'mcp.audit.raw_data_title': 'Vorgangsrohdaten',
  'mcp.audit.raw_data_note': 'Vertrauliche Werte wurden entfernt.',
  'mcp.audit.already_at_state': 'Das Modell ist bereits in diesem Zustand',
  'mcp.audit.restored_steps': '%0: %1 Verlaufsschritte wiederhergestellt',
  'mcp.audit.confirm_title': 'Manuelle Änderungen überschreiten?',
  'mcp.audit.confirm_cross_manual':
    'Der Zielzustand von „%1“ überschreitet %0 manuelle oder unbekannte Änderungen:',
  'mcp.audit.confirm_cross_manual_tail':
    'Diese Änderungen sind ebenfalls betroffen. Fortfahren?',
  'mcp.audit.more_edits': '…und %0 weitere Änderungen',
  'mcp.audit.continue': 'Fortfahren',
  'mcp.audit.ok': 'OK',
  'mcp.audit.restore_failed':
    'Modellverlauf konnte nicht wiederhergestellt werden',
  'mcp.audit.clear_title': 'Vorgangsverlauf löschen',
  'mcp.audit.clear_message':
    'Vorgangsaufzeichnungen löschen? Modell und Undo-Verlauf bleiben unverändert.',
  'mcp.audit.clear': 'Aufzeichnungen löschen',
  'mcp.audit.previous_page': 'Vorherige Seite',
  'mcp.audit.next_page': 'Nächste Seite',
  'mcp.audit.page': 'Seite %0',
  'mcp.audit.per_page': 'Pro Seite',

  // Server controls
  'mcp.server_controls.start': 'Blockbench MCP: Server starten',
  'mcp.server_controls.start_desc': 'MCP-Server starten',
  'mcp.server_controls.stop': 'Blockbench MCP: Server stoppen',
  'mcp.server_controls.stop_desc': 'MCP-Server stoppen und Clients trennen',
  'mcp.server_controls.show_status': 'Blockbench MCP: Serverstatus anzeigen',
  'mcp.server_controls.show_status_desc':
    'Serverstatus und Verbindungen anzeigen',
  'mcp.server_controls.status_title': 'Blockbench MCP-Server',
  'mcp.server_controls.status_state': 'Status',
  'mcp.server_controls.status_address': 'Adresse',
  'mcp.server_controls.status_authentication': 'Bearer-Authentifizierung',
  'mcp.server_controls.state_stopped': 'Gestoppt',
  'mcp.server_controls.state_starting': 'Wird gestartet',
  'mcp.server_controls.state_running': 'Läuft',
  'mcp.server_controls.state_stopping': 'Wird gestoppt',
  'mcp.server_controls.authentication_enabled': 'Aktiviert',
  'mcp.server_controls.authentication_disabled': 'Deaktiviert',
  'mcp.server_controls.starting': 'MCP-Server wird gestartet…',
  'mcp.server_controls.started': 'MCP-Server gestartet: %0',
  'mcp.server_controls.stopped': 'MCP-Server gestoppt',
  'mcp.server_controls.already_running': 'MCP-Server läuft bereits',
  'mcp.server_controls.already_stopped': 'MCP-Server ist bereits gestoppt',
  'mcp.server_controls.network_unavailable':
    'Keine Netzwerkberechtigung; der MCP-Server kann nicht starten',
  'mcp.server_controls.error_title': 'MCP-Server konnte nicht gesteuert werden',

  // Status bar
  'mcp.status.server': 'MCP Server',

  // Settings
  'mcp.settings.category_name': 'Blockbench MCP',
  'mcp.settings.plugin_workspace_name': 'Plugin-Arbeitsbereich',
  'mcp.settings.plugin_workspace_desc':
    'Ordner für optionale Arbeitsbereich-Integrationen.',
  'mcp.settings.plugin_workspace_browse_name': 'Plugin-Arbeitsbereich wählen',
  'mcp.settings.plugin_workspace_browse_desc':
    'Ordner für optionale Integrationen wählen',
  'mcp.settings.plugin_workspace_picker_title': 'Plugin-Arbeitsbereich wählen',
  'mcp.settings.bind_host_name': 'Listen-Adresse',
  'mcp.settings.bind_host_desc': 'Adresse ohne Protokoll oder Port.',
  'mcp.settings.bind_host_warning_title':
    'Der MCP-Server kann aus dem Netzwerk erreichbar sein',
  'mcp.settings.bind_host_warning_message':
    '%0 ist aus dem Netzwerk erreichbar. Token geheim halten.',
  'mcp.settings.bind_host_without_auth_warning_message':
    '%0 ist ohne Authentifizierung aus dem Netzwerk erreichbar.',
  'mcp.settings.bind_host_active_warning':
    'Der MCP-Server lauscht auf der nicht-lokalen Adresse %0',
  'mcp.settings.auth_disabled_active_warning':
    'Bearer-Authentifizierung ist deaktiviert; Server möglichst lokal betreiben',
  'mcp.settings.auth_disabled_network_active_warning':
    'Warnung: %0 ist ohne Authentifizierung erreichbar',
  'mcp.settings.port_name': 'MCP Server Port',
  'mcp.settings.port_desc': 'Port für den MCP-Server.',
  'mcp.settings.endpoint_name': 'MCP Server Endpunkt',
  'mcp.settings.endpoint_desc': 'Endpunkt für den MCP-Server.',
  'mcp.settings.auth_enabled_name': 'MCP-Bearer-Authentifizierung aktivieren',
  'mcp.settings.auth_enabled_desc':
    'MCP-Clients müssen das konfigurierte Bearer-Token senden.',
  'mcp.settings.auth_token_name': 'MCP-Bearer-Token',
  'mcp.settings.auth_token_desc': 'Erforderliches Token für MCP-Clients.',
  'mcp.settings.auth_disabled_inline_warning':
    'Die Bearer-Authentifizierung ist deaktiviert. MCP-Anfragen benötigen kein Token.',
  'mcp.settings.regenerate_token_name': 'MCP-Token neu erzeugen',
  'mcp.settings.regenerate_token_desc':
    'Token ersetzen und Clients neu verbinden.',
  'mcp.settings.token_regenerated':
    'Neues MCP-Token gespeichert; Server und Clients neu verbinden',
  'mcp.settings.audit_retention_name': 'Aufbewahrung des Vorgangsverlaufs',
  'mcp.settings.audit_retention_desc':
    'Höchstens %0 lokale Vorgangsaufzeichnungen.',
  'mcp.settings.audit_page_size_name': 'Vorgänge pro Seite',
  'mcp.settings.audit_page_size_desc': 'Standardgröße der Verlaufsseiten.',
  'mcp.settings.audit_page_size_option': '%0 Vorgänge',
  'mcp.settings.audit_scope_name': 'Standard-Modellbereich',
  'mcp.settings.audit_scope_desc':
    'Aktuelles Modell oder Suche in allen Modellen.',
  'mcp.settings.audit_scope_current': 'Aktuelles Modell',
  'mcp.settings.audit_scope_all': 'Alle Modelle (nur Suche)',

  'mcp.project.read_only': 'Projekt ist schreibgeschützt',
  'mcp.project.state_read_only': 'Schreibgeschützt',
  'mcp.project.state_writable': 'Beschreibbar',
  'mcp.project.make_read_only': 'Projekt schreibschützen',
  'mcp.project.make_writable': 'Projekt beschreibbar machen',
  'mcp.project.save_blocked':
    'Schreibgeschütztes Projekt kann nicht gespeichert werden',

  'mcp.dialog.cancel': 'Abbrechen',
  'mcp.dialog.close': 'Schließen',
};

// Japanese translations
const ja: Record<string, string> = {
  // Audit panel
  'mcp.audit.panel_name': 'MCP 操作履歴',
  'mcp.audit.show_panel': 'Blockbench MCP: 操作履歴を表示',
  'mcp.audit.show_panel_description': 'MCP 操作の確認とモデル状態の復元',
  'mcp.audit.open_project_title': '先にプロジェクトを開いてください',
  'mcp.audit.open_project_message':
    'Blockbench プロジェクトを開くか作成してください。',
  'mcp.audit.search_placeholder': 'MCP 操作を検索...',
  'mcp.audit.refresh': '更新',
  'mcp.audit.settings': 'プラグイン設定',
  'mcp.audit.hide': 'パネルを隠す',
  'mcp.audit.model': 'モデル',
  'mcp.audit.current_model': '現在のモデル',
  'mcp.audit.current_model_named': '%0（現在のモデル）',
  'mcp.audit.all_models_search': '全モデル（検索のみ）',
  'mcp.audit.all_models_readonly': '復元するモデルを 1 つ選択してください。',
  'mcp.audit.untitled': '無題',
  'mcp.audit.status_running': '実行中',
  'mcp.audit.status_success': '成功',
  'mcp.audit.status_error': '失敗',
  'mcp.audit.timeline_current': '現在のモデル状態',
  'mcp.audit.timeline_undone': '取り消された操作',
  'mcp.audit.tool': 'ツール',
  'mcp.audit.all_tools': '全ツール',
  'mcp.audit.loading': '操作を読み込み中...',
  'mcp.audit.no_operations': '一致する操作はありません。',
  'mcp.audit.running': '実行中',
  'mcp.audit.started': '開始',
  'mcp.audit.details_unavailable': '詳細は利用できません。',
  'mcp.audit.restore_before': 'ここまで元に戻す',
  'mcp.audit.restore_after': 'ここまでやり直す',
  'mcp.audit.restore_before_help': 'この操作の直前まで戻す',
  'mcp.audit.restore_after_help': 'この操作の直後まで進める',
  'mcp.audit.show_raw_data': '生データを表示',
  'mcp.audit.loading_raw_data': '生データを読み込み中...',
  'mcp.audit.raw_data_title': '操作の生データ',
  'mcp.audit.raw_data_note': '機密値は削除済みです。',
  'mcp.audit.already_at_state': 'モデルはすでにこの状態です',
  'mcp.audit.restored_steps': '%0: 履歴を %1 段階移動しました',
  'mcp.audit.confirm_title': '手動編集をまたぎますか？',
  'mcp.audit.confirm_cross_manual':
    '「%1」の移動先までに %0 件の手動または不明な編集があります:',
  'mcp.audit.confirm_cross_manual_tail':
    'これらの編集にも影響します。続行しますか？',
  'mcp.audit.more_edits': '…ほか %0 件',
  'mcp.audit.continue': '続行',
  'mcp.audit.ok': 'OK',
  'mcp.audit.restore_failed': 'モデル履歴を復元できません',
  'mcp.audit.clear_title': '操作履歴を消去',
  'mcp.audit.clear_message':
    '操作記録を削除しますか？モデルと Undo 履歴は変わりません。',
  'mcp.audit.clear': '記録を削除',
  'mcp.audit.previous_page': '前のページ',
  'mcp.audit.next_page': '次のページ',
  'mcp.audit.page': '%0 ページ',
  'mcp.audit.per_page': '表示件数',

  // Server controls
  'mcp.server_controls.start': 'Blockbench MCP: サーバーを開始',
  'mcp.server_controls.start_desc': 'MCP サーバーを開始',
  'mcp.server_controls.stop': 'Blockbench MCP: サーバーを停止',
  'mcp.server_controls.stop_desc': 'MCP サーバーを停止して接続を解除',
  'mcp.server_controls.show_status': 'Blockbench MCP: サーバー状態を表示',
  'mcp.server_controls.show_status_desc': 'サーバー状態と接続を表示',
  'mcp.server_controls.status_title': 'Blockbench MCP サーバー',
  'mcp.server_controls.status_state': '状態',
  'mcp.server_controls.status_address': 'アドレス',
  'mcp.server_controls.status_authentication': 'Bearer 認証',
  'mcp.server_controls.state_stopped': '停止中',
  'mcp.server_controls.state_starting': '開始中',
  'mcp.server_controls.state_running': '実行中',
  'mcp.server_controls.state_stopping': '停止処理中',
  'mcp.server_controls.authentication_enabled': '有効',
  'mcp.server_controls.authentication_disabled': '無効',
  'mcp.server_controls.starting': 'MCP サーバーを開始中…',
  'mcp.server_controls.started': 'MCP サーバーを開始しました: %0',
  'mcp.server_controls.stopped': 'MCP サーバーを停止しました',
  'mcp.server_controls.already_running': 'MCP サーバーは実行中です',
  'mcp.server_controls.already_stopped': 'MCP サーバーは停止中です',
  'mcp.server_controls.network_unavailable':
    'ネットワーク権限がないため MCP サーバーを開始できません',
  'mcp.server_controls.error_title': 'MCP サーバーを操作できません',

  // Status bar
  'mcp.status.server': 'MCPサーバー',

  // Settings
  'mcp.settings.category_name': 'Blockbench MCP',
  'mcp.settings.plugin_workspace_name': 'プラグインワークスペース',
  'mcp.settings.plugin_workspace_desc':
    'オプションのワークスペース連携で使用するフォルダー。',
  'mcp.settings.plugin_workspace_browse_name': 'プラグインワークスペースを選択',
  'mcp.settings.plugin_workspace_browse_desc':
    'オプション連携で使用するフォルダーを選択',
  'mcp.settings.plugin_workspace_picker_title':
    'プラグインワークスペースを選択',
  'mcp.settings.bind_host_name': '待ち受けアドレス',
  'mcp.settings.bind_host_desc': 'スキームやポートを含まないアドレス。',
  'mcp.settings.bind_host_warning_title':
    'MCPサーバーがネットワークから到達可能です',
  'mcp.settings.bind_host_warning_message':
    '%0 はネットワークから到達できます。トークンを保護してください。',
  'mcp.settings.bind_host_without_auth_warning_message':
    '%0 は認証なしでネットワークから到達できます。',
  'mcp.settings.bind_host_active_warning':
    'MCP サーバーは非ループバックアドレス %0 で待ち受けています',
  'mcp.settings.auth_disabled_active_warning':
    'Bearer 認証は無効です。可能ならローカルでのみ使用してください',
  'mcp.settings.auth_disabled_network_active_warning':
    '警告: %0 は認証なしで到達できます',
  'mcp.settings.port_name': 'MCPサーバーポート',
  'mcp.settings.port_desc': 'MCPサーバーのポート。',
  'mcp.settings.endpoint_name': 'MCPサーバーエンドポイント',
  'mcp.settings.endpoint_desc': 'MCPサーバーのエンドポイント。',
  'mcp.settings.auth_enabled_name': 'MCP Bearer 認証を有効にする',
  'mcp.settings.auth_enabled_desc':
    'MCPクライアントに設定済みのBearerトークンを要求します。',
  'mcp.settings.auth_token_name': 'MCP Bearer トークン',
  'mcp.settings.auth_token_desc': 'MCP クライアントに必要なトークン。',
  'mcp.settings.auth_disabled_inline_warning':
    'Bearer認証は無効です。MCPリクエストにトークンは不要です。',
  'mcp.settings.regenerate_token_name': 'MCP トークンを再生成',
  'mcp.settings.regenerate_token_desc':
    'トークンを置き換えてクライアントを再接続します。',
  'mcp.settings.token_regenerated':
    '新しい MCP トークンを保存しました。サーバーとクライアントを再接続してください',
  'mcp.settings.audit_retention_name': '操作履歴の保存件数',
  'mcp.settings.audit_retention_desc':
    'ローカルに保存する操作記録は最大 %0 件です。',
  'mcp.settings.audit_page_size_name': '1 ページの操作数',
  'mcp.settings.audit_page_size_desc': '履歴ページの標準表示件数。',
  'mcp.settings.audit_page_size_option': '%0 件',
  'mcp.settings.audit_scope_name': '標準モデル範囲',
  'mcp.settings.audit_scope_desc': '現在のモデル、または全モデル検索。',
  'mcp.settings.audit_scope_current': '現在のモデル',
  'mcp.settings.audit_scope_all': '全モデル（検索のみ）',

  'mcp.project.read_only': 'プロジェクトは読み取り専用です',
  'mcp.project.state_read_only': '読み取り専用',
  'mcp.project.state_writable': '書き込み可能',
  'mcp.project.make_read_only': 'プロジェクトを読み取り専用にする',
  'mcp.project.make_writable': 'プロジェクトを書き込み可能にする',
  'mcp.project.save_blocked': '読み取り専用プロジェクトは保存できません',

  'mcp.dialog.cancel': 'キャンセル',
  'mcp.dialog.close': '閉じる',
};

// Chinese (Simplified) translations
const zh: Record<string, string> = {
  // 操作审计面板
  'mcp.audit.panel_name': 'MCP 操作历史',
  'mcp.audit.show_panel': 'Blockbench MCP：显示操作历史',
  'mcp.audit.show_panel_description': '查看并恢复 MCP 操作历史',
  'mcp.audit.open_project_title': '请先打开项目',
  'mcp.audit.open_project_message': '请先打开或创建 Blockbench 项目。',
  'mcp.audit.search_placeholder': '搜索 MCP 操作……',
  'mcp.audit.refresh': '刷新',
  'mcp.audit.settings': '插件设置',
  'mcp.audit.hide': '隐藏面板',
  'mcp.audit.model': '模型',
  'mcp.audit.current_model': '当前模型',
  'mcp.audit.current_model_named': '%0（当前模型）',
  'mcp.audit.all_models_search': '全部模型（只读搜索）',
  'mcp.audit.all_models_readonly': '恢复历史前请选择一个模型。',
  'mcp.audit.untitled': '未命名',
  'mcp.audit.status_running': '进行中',
  'mcp.audit.status_success': '成功',
  'mcp.audit.status_error': '失败',
  'mcp.audit.timeline_current': '当前模型状态',
  'mcp.audit.timeline_undone': '已撤回的操作',
  'mcp.audit.tool': '工具',
  'mcp.audit.all_tools': '全部工具',
  'mcp.audit.loading': '正在读取操作……',
  'mcp.audit.no_operations': '这个模型没有符合条件的操作。',
  'mcp.audit.running': '进行中',
  'mcp.audit.started': '开始时间',
  'mcp.audit.details_unavailable': '这条记录的详情已经不可用。',
  'mcp.audit.restore_before': '撤回到此处',
  'mcp.audit.restore_after': '重做到此处',
  'mcp.audit.restore_before_help': '恢复到本次操作之前',
  'mcp.audit.restore_after_help': '恢复到本次操作之后',
  'mcp.audit.show_raw_data': '查看原始数据',
  'mcp.audit.loading_raw_data': '正在读取原始数据……',
  'mcp.audit.raw_data_title': '操作原始数据',
  'mcp.audit.raw_data_note': '敏感值已脱敏。',
  'mcp.audit.already_at_state': '这个模型已经处于该状态',
  'mcp.audit.restored_steps': '%0：已跨过 %1 个历史步骤完成恢复',
  'mcp.audit.confirm_title': '要跨过手工编辑吗？',
  'mcp.audit.confirm_cross_manual':
    '把模型“%1”恢复到这里，会跨过 %0 个手工或来源未知的编辑：',
  'mcp.audit.confirm_cross_manual_tail': '这些编辑也会受影响，是否继续？',
  'mcp.audit.more_edits': '……以及另外 %0 个编辑',
  'mcp.audit.continue': '继续',
  'mcp.audit.ok': '确定',
  'mcp.audit.restore_failed': '无法恢复模型历史',
  'mcp.audit.clear_title': '清空操作记录',
  'mcp.audit.clear_message': '删除操作记录吗？模型和 Undo 历史不会改变。',
  'mcp.audit.clear': '清空记录',
  'mcp.audit.previous_page': '上一页',
  'mcp.audit.next_page': '下一页',
  'mcp.audit.page': '第 %0 页',
  'mcp.audit.per_page': '每页',

  // Status bar
  'mcp.status.server': 'MCP服务器',

  // 服务控制
  'mcp.server_controls.start': 'Blockbench MCP：启动服务器',
  'mcp.server_controls.start_desc': '启动 MCP 服务器',
  'mcp.server_controls.stop': 'Blockbench MCP：停止服务器',
  'mcp.server_controls.stop_desc': '停止服务器并断开客户端',
  'mcp.server_controls.show_status': 'Blockbench MCP：显示服务器状态',
  'mcp.server_controls.show_status_desc': '显示服务器状态与连接',
  'mcp.server_controls.status_title': 'Blockbench MCP 服务器',
  'mcp.server_controls.status_state': '状态',
  'mcp.server_controls.status_address': '地址',
  'mcp.server_controls.status_authentication': 'Bearer 认证',
  'mcp.server_controls.state_stopped': '已停止',
  'mcp.server_controls.state_starting': '正在启动',
  'mcp.server_controls.state_running': '正在运行',
  'mcp.server_controls.state_stopping': '正在停止',
  'mcp.server_controls.authentication_enabled': '已启用',
  'mcp.server_controls.authentication_disabled': '已停用',
  'mcp.server_controls.starting': '正在启动 MCP 服务器……',
  'mcp.server_controls.started': 'MCP 服务器已启动：%0',
  'mcp.server_controls.stopped': 'MCP 服务器已停止',
  'mcp.server_controls.already_running': 'MCP 服务器已经在运行',
  'mcp.server_controls.already_stopped': 'MCP 服务器已经停止',
  'mcp.server_controls.network_unavailable':
    '没有可用的网络权限，无法启动 MCP 服务器',
  'mcp.server_controls.error_title': '无法控制 MCP 服务器',

  // Settings
  'mcp.settings.category_name': 'Blockbench MCP',
  'mcp.settings.plugin_workspace_name': '插件工作区',
  'mcp.settings.plugin_workspace_desc': '供可选工作区功能使用的目录。',
  'mcp.settings.plugin_workspace_browse_name': '选择插件工作区',
  'mcp.settings.plugin_workspace_browse_desc': '选择供可选功能使用的目录',
  'mcp.settings.plugin_workspace_picker_title': '选择插件工作区',
  'mcp.settings.bind_host_name': '监听地址',
  'mcp.settings.bind_host_desc': '地址不含协议和端口。',
  'mcp.settings.bind_host_warning_title': 'MCP 服务可能暴露到网络',
  'mcp.settings.bind_host_warning_message': '%0 可从网络访问，请妥善保管令牌。',
  'mcp.settings.bind_host_without_auth_warning_message':
    '%0 可从网络无认证访问。',
  'mcp.settings.bind_host_active_warning': 'MCP 服务器正在非回环地址 %0 上监听',
  'mcp.settings.auth_disabled_active_warning':
    'Bearer 认证已停用，请保持仅限本机访问',
  'mcp.settings.auth_disabled_network_active_warning': '警告：%0 可无认证访问',
  'mcp.settings.port_name': '服务端口',
  'mcp.settings.port_desc': 'MCP 服务使用的 TCP 端口。',
  'mcp.settings.endpoint_name': '服务端点',
  'mcp.settings.endpoint_desc': 'MCP 客户端使用的 HTTP 路径。',
  'mcp.settings.auth_enabled_name': '启用 MCP Bearer 认证',
  'mcp.settings.auth_enabled_desc':
    '要求 MCP 客户端发送下方配置的 Bearer 令牌。',
  'mcp.settings.auth_token_name': 'MCP Bearer 令牌',
  'mcp.settings.auth_token_desc': 'MCP 客户端所需令牌。',
  'mcp.settings.auth_disabled_inline_warning':
    'Bearer 认证已关闭，MCP 请求不再需要令牌。',
  'mcp.settings.regenerate_token_name': '重新生成 MCP 令牌',
  'mcp.settings.regenerate_token_desc': '替换令牌并重新连接客户端。',
  'mcp.settings.token_regenerated': '新 MCP 令牌已保存，请重新连接客户端',
  'mcp.settings.audit_retention_name': '操作记录保留数量',
  'mcp.settings.audit_retention_desc': '本地最多保留 %0 条记录。',
  'mcp.settings.audit_page_size_name': '操作面板默认每页数量',
  'mcp.settings.audit_page_size_desc': '默认每页记录数。',
  'mcp.settings.audit_page_size_option': '每页 %0 条',
  'mcp.settings.audit_scope_name': '操作记录默认模型范围',
  'mcp.settings.audit_scope_desc': '当前模型或全部模型搜索。',
  'mcp.settings.audit_scope_current': '当前模型',
  'mcp.settings.audit_scope_all': '全部模型（只读搜索）',

  'mcp.project.read_only': '项目为只读',
  'mcp.project.state_read_only': '只读',
  'mcp.project.state_writable': '可写',
  'mcp.project.make_read_only': '将项目设为只读',
  'mcp.project.make_writable': '将项目设为可写',
  'mcp.project.save_blocked': '只读项目无法保存',

  'mcp.dialog.cancel': '取消',
  'mcp.dialog.close': '关闭',
};

export const translations: Record<string, Record<string, string>> = {
  en,
  de,
  ja,
  zh,
};

export function setupI18n(): void {
  for (const [langCode, strings] of Object.entries(translations)) {
    Language.addTranslations(langCode, strings);
  }
}
