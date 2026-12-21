import { isIPv4, isIPv6 } from 'node:net';

const IPV6_GROUP_COUNT = 8;
const PREFIX_GROUP_COUNT = 4;
const MAPPED_IPV4_PREFIX = '::ffff:';

// One person on IPv6 usually holds a whole /64 and can switch addresses inside it, so every
// IPv6 address in the same /64 is one visitor. IPv4 addresses are used as they are.
export function readVisitorKey(clientAddress: string): string {
  const address = removeZone(clientAddress).toLowerCase();
  if (!isIPv6(address)) {
    return clientAddress;
  }
  const mappedIPv4 = readMappedIPv4(address);
  if (mappedIPv4 !== undefined) {
    return mappedIPv4;
  }
  const prefixGroups = expandIPv6(address).slice(0, PREFIX_GROUP_COUNT);
  return `${prefixGroups.join(':')}::/64`;
}

function removeZone(address: string): string {
  const zoneIndex = address.indexOf('%');
  if (zoneIndex === -1) {
    return address;
  }
  return address.slice(0, zoneIndex);
}

// ::ffff:203.0.113.5 is an IPv4 client on a dual-stack socket.
function readMappedIPv4(address: string): string | undefined {
  if (!address.startsWith(MAPPED_IPV4_PREFIX)) {
    return undefined;
  }
  const embedded = address.slice(MAPPED_IPV4_PREFIX.length);
  if (!isIPv4(embedded)) {
    return undefined;
  }
  return embedded;
}

// Returns all eight groups without leading zeros. An embedded IPv4 tail fills the last two
// groups; its value never reaches the /64 prefix, so it is written as zeros.
function expandIPv6(address: string): string[] {
  const lastColonIndex = address.lastIndexOf(':');
  const lastPart = address.slice(lastColonIndex + 1);
  const withoutIPv4Tail = isIPv4(lastPart) ? `${address.slice(0, lastColonIndex + 1)}0:0` : address;
  const halves = withoutIPv4Tail.split('::');
  const headGroups = splitGroups(halves[0]);
  const tailGroups = splitGroups(halves[1]);
  const missingCount = IPV6_GROUP_COUNT - headGroups.length - tailGroups.length;
  const zeroGroups = new Array<string>(Math.max(0, missingCount)).fill('0');
  const groups = [...headGroups, ...zeroGroups, ...tailGroups];
  return groups.map((group) => Number.parseInt(group, 16).toString(16));
}

function splitGroups(part: string | undefined): string[] {
  if (part === undefined || part.length === 0) {
    return [];
  }
  return part.split(':');
}
