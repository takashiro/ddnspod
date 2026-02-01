import fs from 'fs';
import fsp from 'fs/promises';
import os from 'os';
import ip from 'ip';
import tencentcloud from 'tencentcloud-sdk-nodejs-dnspod';

const { Client } = tencentcloud.dnspod.v20210323;

const config = await import('./ddnspod.config.js');
const dataFile = '.ddnspod';

const client = new Client({
	credential: {
		secretId: config.secretId,
		secretKey: config.secretKey,
	},
	profile: {
		httpProfile: {
			endpoint: 'dnspod.tencentcloudapi.com',
		},
	},
});

function findMyIp(): string {
	const networks = os.networkInterfaces();
	const configs = networks[config.networkInterface];
	if (!configs) {
		throw new Error('The network interface does not exist.');
	}

	const ipv6 = configs.filter((config) => !config.internal && config.family === 'IPv6' && ip.isPublic(config.address));
	return ipv6[0].address;
}

console.log(`Domain: ${config.domain}`);
console.log(`Subdomain: ${config.subdomain}`);

const myIp = findMyIp();
console.log(`IP: ${myIp}`);

if (fs.existsSync(dataFile)) {
	const prevIp = await fsp.readFile(dataFile, 'utf-8');
	if (prevIp === myIp) {
		console.log('Not changed.');
		process.exit(0);
	}
}

const { RecordList: records } = await client.DescribeRecordList({
	Domain: config.domain,
	Subdomain: config.subdomain,
});
if (!records || records.length < 1) {
	throw new Error('Failed to find corresponding records. Please manually create it first.');
}

const [record] = records;
if (record.Type === 'AAAA' && record.Value === myIp) {
	console.log('Already updated.');
	await fsp.writeFile('.ddnspod', myIp);
	process.exit(0);
}

await client.ModifyRecord({
	Domain: config.domain,
	SubDomain: config.subdomain,
	RecordType: 'AAAA',
	RecordId: record.RecordId,
	RecordLine: record.Line,
	Value: myIp,
});

await fsp.writeFile('.ddnspod', myIp);
