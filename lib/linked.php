<?php
// WHAT WOULD HAPPEN TO THE OTHER RECORDS if this one were deleted? Nothing is deleted here. Called by init_api.php:
//   GET apiV1/get/outing/?_linked=outings&uuid=...   answers linked = [{server, table, action, number, uuids}]
// action: BLOCK  must be deleted first, or linked to another record   ERASE  deleted with it   EMPTY  kept, without the link
// The links are the foreign keys of MySQL. They can go far: a record deleted with this one may itself be needed by others.
// Only for administrators who may delete in this table. Common.js shows the answer: see removeRecord()

const LINKED_SHOWN = 20; // uuids given for each table
const LINKED_DEPTH = 5; // links followed one after the other

function show_linked_records($table, $uuid) {
	global $_ADMINISTRATOR, $_JSON;
	if (!is_string($table) || !is_uuid($uuid)) http_reply(400, 'invalid_uuid');
	// The name of the table goes into the queries: it must be one of the rights of this account, so nothing else can be slipped in
	if (($_ADMINISTRATOR['table_'.$table] ?? 0) < 4) http_reply(400, 'permission_denied_to_delete_'.$table);
	$_JSON['linked'] = merge_links(linked_records(MYSQL_BASE, $table, '`uuid`=?', $uuid));
	http_reply(200);
}

// The records that point to those of a table that meet $condition, then those that point to the ones deleted with them
function linked_records(string $server, string $table, string $condition, string $uuid, int $depth = 1): array {
	$links = array();
	foreach (keys_to($server, $table) as $key)
	{
		$action = array('CASCADE' => 'ERASE', 'SET NULL' => 'EMPTY')[$key['rule']] ?? 'BLOCK';
		$linked = "`".$key['field']."` IN (SELECT `".$key['target']."` FROM `".$server."`.`".$table."` WHERE ".$condition.")";
		$link = count_linked($key['server'], $key['table'], $linked, $uuid, $action);
		if (!$link) continue;
		$links[] = $link;
		if (($action == 'ERASE') && ($depth < LINKED_DEPTH)) array_push($links, ...linked_records($key['server'], $key['table'], $linked, $uuid, $depth + 1));
	}
	return $links;
}

// The foreign keys that point to a table
function keys_to(string $server, string $table): array {
	return mysqli_fetch_all(sql_prepared("SELECT k.`TABLE_SCHEMA` AS `server`, k.`TABLE_NAME` AS `table`, k.`COLUMN_NAME` AS `field`, k.`REFERENCED_COLUMN_NAME` AS `target`, r.`DELETE_RULE` AS `rule` "
		."FROM `information_schema`.`KEY_COLUMN_USAGE` k JOIN `information_schema`.`REFERENTIAL_CONSTRAINTS` r "
		."ON r.`CONSTRAINT_SCHEMA`=k.`CONSTRAINT_SCHEMA` AND r.`TABLE_NAME`=k.`TABLE_NAME` AND r.`CONSTRAINT_NAME`=k.`CONSTRAINT_NAME` "
		."WHERE k.`REFERENCED_TABLE_SCHEMA`=? AND k.`REFERENCED_TABLE_NAME`=? ORDER BY k.`TABLE_NAME`, k.`COLUMN_NAME`", $server, $table), MYSQLI_ASSOC);
}

// How many, and which ones. null if there are none. A table that this administrator may not read is named, without a number
function count_linked(string $server, string $table, string $condition, string $uuid, string $action): ?array {
	global $_ADMINISTRATOR;
	$from = " FROM `".$server."`.`".$table."` WHERE ".$condition;
	$number = (int)mysqli_fetch_row(sql_prepared("SELECT COUNT(*)".$from, $uuid))[0];
	if (!$number) return null;
	$link = array('server' => $server, 'table' => $table, 'action' => $action, 'number' => null, 'uuids' => array());
	if (($_ADMINISTRATOR['table_'.$table] ?? 0) < 1) return $link;
	$link['number'] = $number;
	$link['uuids'] = array_column(mysqli_fetch_all(sql_prepared("SELECT `uuid`".$from." ORDER BY `uuid` LIMIT ".LINKED_SHOWN, $uuid), MYSQLI_ASSOC), 'uuid');
	return $link;
}

// A table reached by two paths is shown once, with the larger number
function merge_links(array $links): array {
	$merged = array();
	foreach ($links as $link)
	{
		$key = $link['server'].'.'.$link['table'].'.'.$link['action'];
		if (!isset($merged[$key]) || ($link['number'] > $merged[$key]['number'])) $merged[$key] = $link;
	}
	return array_values($merged);
}
