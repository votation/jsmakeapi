// WRITE THE OPENAPI DOCUMENTATION OF A DATABASE (openapi.json)

// THE TYPE OF A FIELD
function openApiType(info) {
	if (info.TEST == 'boolean') return 'boolean';
	if (info.TEST == 'int') return 'integer';
	if (info.MULTILNG) return 'object';
	return 'string';
}

// FICTITIOUS EXAMPLES: start of the field name => example (addresses, numbers and domains reserved for examples)
const OPENAPI_EXAMPLES = {
	email: 'first.last@example.org', phone: '33199000000', contactphone: '33199000000', contactname: 'Alex Example', contactinfo: 'first.last@example.org',
	firstnames: 'Alex', lastnames: 'Example', username: 'alex', name: 'Alex Example',
	birthplace: 'Exampletown', city: 'Exampletown', address: '1 rue de l\'Example', zipcode: '00000', department: 'Example', region: 'Example',
	country: 'FRA', citizenship: 'FRA', iso3: 'FRA', iso2: 'fr', lang: 'fr', currency: 'eur', donation_currency: 'eur',
	timezone: 'Europe/Paris', utc: '+01:00', ip: '192.0.2.1', url: 'https://www.example.org', website: 'https://www.example.org', link: 'https://www.example.org', hostname: 'www.example.org',
	photo: 'exemple.jpg', flag: 'exemple.png', illustration: 'exemple.jpg'
};

// FICTITIOUS EXAMPLE OF A FIELD, built from its type and name. Never a real value: openapi.json is published.
// The values are fixed, so that two runs give the same file.
function openApiExample(field, info) {
	if (info.ENUM) return enumValues(info)[0];
	if (info.PASSWORD) return 'a long sentence is easy to remember';
	if (info.MULTILNG && info.FILE) return {en: '0123456789abcdef0123456789abcdef.mp3', fr: 'fedcba9876543210fedcba9876543210.mp3'};
	if (info.MULTILNG) return {en: 'Hello!', fr: 'Bonjour !', es: '¡Buenos días!'};
	const byType = {boolean: false, uuid: '12345678-1234-4123-8123-123456789abc', date: '2000-01-31', datetime: '2000-01-31 12:00:00', int: 1, decimal: '1.0', json: '{}'};
	if (info.TEST in byType) return byType[info.TEST];
	const example = OPENAPI_EXAMPLES[field] ?? OPENAPI_EXAMPLES[field.replace(/\d+$/, '')] ?? 'Example text';
	return [...example].slice(0, info.LENGTH ?? 255).join('');
}

// THE FIELDS OF A TABLE
function openApiProperties(fields) {
	const properties = {};
	for (const [field, info] of Object.entries(fields))
	{
		const property = {type: openApiType(info)};
		if (info.PASSWORD) Object.assign(property, {format: 'password', writeOnly: true});
		if (info.MULTILNG) property.additionalProperties = {type: 'string'};
		if (info.NULLABLE == 'YES') property.nullable = true;
		if (info.ENUM) property.enum = [...enumValues(info), ...(property.nullable ? [null] : [])];
		property.description = info.COMMENT + (info.LENGTH ? ` (MAX LENGTH ${info.LENGTH} !)` : '');
		property.example = openApiExample(field, info);
		properties[field] = property;
	}
	return properties;
}

// THE TOP OF THE DOCUMENT. extraPaths = paths written by hand, responses = shared responses
function openApiHeader(base, info, tables, extraPaths, responses) {
	return {
		openapi: '3.0.0',
		info: {
			description: info.description.replaceAll('{base}', base),
			version: '1.0.0',
			title: info.title.replaceAll('{base}', base),
			contact: {email: info.email}
		},
		servers: [{url: './apiV1'}],
		tags: tables.map(t => ({name: ucfirst(t.table), description: t.schema.COMMENT.replace(/^[^[\]]*\[[^\]]*\] ?/, '')})),
		paths: {...extraPaths},
		components: {
			parameters: {AcceptLanguage: {name: 'Accept-Language', in: 'header', description: 'Language asked for by the client, otherwise the default language', schema: {type: 'string', example: 'fr-CH, fr;q=0.9, en;q=0.8, de;q=0.7, *;q=0.5'}}},
			responses: {...responses},
			schemas: {},
			securitySchemes: {JWTAuth: {type: 'http', scheme: 'bearer', bearerFormat: 'JWT'}}
		}
	};
}

// ADD A TABLE TO THE DOCUMENT: its schema, its responses and its methods
function openApiTable(t, openapi) {
	const {table, one, schema} = t;
	const reference = {$ref: `#/components/schemas/${one}`};
	const headers = {Authorization: {schema: {type: 'string'}, description: 'The token to use'}};
	const properties = openApiProperties(schema.FIELDS);
	const required = schema.REQUIREDS ? {required: schema.REQUIREDS} : {}; // OpenAPI forbids an empty list

	openapi.components.schemas[one] = {type: 'object', ...required, properties};
	openapi.components.responses[`${one}Response`] = {headers, description: `Details of ${one}`,
		content: {'application/json': {schema: {type: 'object', required: [one], properties: {[one]: reference}}}}};
	openapi.components.responses[`${one}CollectionResponse`] = {headers, description: `List of ${table}`,
		content: {'application/json': {schema: {type: 'object', title: `${ucfirst(table)}Collection`, required: [table], properties: {[table]: {type: 'array', items: reference}}}}}};

	// What all the methods have in common. success = name of the response when all goes well
	const method = (summary, success, details = {}) => ({
		tags: [ucfirst(table)],
		summary: `${summary} ${schema.COMMENT}`,
		security: [{JWTAuth: {}}],
		...details,
		responses: Object.fromEntries([['200', success], ['400', 'ValidationExceptionResponse'], ['500', 'ExceptionResponse']]
			.map(([code, name]) => [code, {$ref: `#/components/responses/${name}`}]))
	});
	// The API reads a single parameter, which has the name of the record and holds its fields in JSON
	const body = record => ({requestBody: {required: true, content: {'application/x-www-form-urlencoded': {
		schema: {type: 'object', required: [one], properties: {[one]: record}},
		encoding: {[one]: {contentType: 'application/json'}}}}}});
	const byUuid = {parameters: [{name: 'uuid', in: 'path', required: true, schema: {type: 'string'}}]};
	const uuid = {type: 'string', description: 'Universal unique identifier', example: '12345678-1234-4123-8123-123456789abc'};

	// Search: all the fields, except the secret ones, then the pages if the table can be browsed
	const filters = Object.entries(schema.FIELDS).filter(([, info]) => (schema.MODE == 'PUBLIC') || !info.SECRET);
	const search = [{in: 'query', name: 'filter', style: 'deepObject', explode: true,
		schema: {type: 'object', properties: Object.fromEntries(filters.map(([field, info]) => [field, {type: openApiType(info)}]))}}];
	if (t.listable) search.push(
		{in: 'query', name: '_page', description: 'Page number', schema: {type: 'integer', minimum: 1, default: 1}},
		{in: 'query', name: '_limit', description: 'Records per page', schema: {type: 'integer', minimum: 1, maximum: 100, default: 10}},
		{in: 'query', name: '_order', description: "Sort field, preceded by - for the reverse order", schema: {type: 'string'}});

	const paths = openapi.paths;
	paths[`/post/${one}`] = {post: method(`Add one ${one}`, `${one}Response`, body({type: 'object', properties, ...required}))};
	paths[`/put/${one}`] = {put: method(`Edit one ${one}`, `${one}Response`, body({type: 'object', properties: {...properties, uuid}, required: ['uuid']}))};
	paths[`/get/${one}/{uuid}`] = {get: method(`Get one ${one} by its UUID`, `${one}Response`, byUuid)};
	if (t.hasMy) paths[`/my/${one}`] = {get: method(`Get my ${table}`, `${one}CollectionResponse`)};
	paths[`/count/${one}`] = {get: method(`Count ${table}`, 'IntegerResponse')};
	// Free content: nobody knows it in advance
	paths[`/summary/${one}`] = {get: method(`Summary of ${table}, for the person who asks`, 'ValidationExceptionResponse')};
	paths[`/summary/${one}`].get.responses[200] = {description: 'Free content: see the code blocks of this method', content: {'application/json': {schema: {type: 'object'}}}};
	paths[`/delete/${one}/{uuid}`] = {delete: method(`Delete one ${one} by its UUID`, 'BooleanResponse', byUuid)};
	paths[`/search/${one}`] = {get: method(`Search ${one} by criteria`, `${one}CollectionResponse`, {parameters: search})};
}
