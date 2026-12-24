import { describe, expect, it } from 'vitest';
import { bucketIn, endpointOf } from '../src/shared/bucket-address.ts';

describe('reading where a bucket is', () => {
  it.each([
    [
      'Cloudflare R2',
      'https://abc123.r2.cloudflarestorage.com/rentals',
      'https://abc123.r2.cloudflarestorage.com',
    ],
    ['Amazon S3', 'https://rentals.s3.us-east-2.amazonaws.com/', 'https://s3.us-east-2.amazonaws.com'],
    [
      'Backblaze B2, as it is shown',
      's3.us-west-004.backblazeb2.com',
      'https://s3.us-west-004.backblazeb2.com',
    ],
    ['DigitalOcean', 'https://rentals.nyc3.digitaloceanspaces.com', 'https://nyc3.digitaloceanspaces.com'],
    [
      'a server of their own',
      ' https://files.example.com:9000/s3/rentals/ ',
      'https://files.example.com:9000/s3',
    ],
    ['an address with no bucket in it', 'https://files.example.com/s3', 'https://files.example.com/s3'],
  ])('understands %s', (_name, address, endpoint) => {
    expect(endpointOf(address, 'rentals')).toBe(endpoint);
  });

  it.each([
    ['nothing', ''],
    ['words', 'my bucket'],
    ['an address that is not encrypted', 'http://files.example.com'],
    ['another kind of address', 'ftp://files.example.com'],
    ['this computer', 'https://localhost:9000'],
    ['a bare number address', 'https://10.0.0.1'],
    ['a number address in disguise', 'https://0x7f.1'],
    ['a long number address', 'https://[::1]'],
    ['a name only one network knows', 'https://storage'],
    ['a password in the address', 'https://sam:secret@files.example.com'],
    ['a signed link', 'https://files.example.com/rentals?X-Amz-Signature=abc'],
  ])('refuses %s', (_name, address) => {
    expect(endpointOf(address, 'rentals')).toBeNull();
  });

  it.each([
    ['https://abc123.r2.cloudflarestorage.com/old', 'https://abc123.r2.cloudflarestorage.com'],
    ['https://old.s3.us-east-2.amazonaws.com', 'https://s3.us-east-2.amazonaws.com'],
    ['https://old.nyc3.digitaloceanspaces.com', 'https://nyc3.digitaloceanspaces.com'],
  ])('goes by the bucket name the owner typed, not the one in %s', (address, endpoint) => {
    expect(endpointOf(address, 'rentals')).toBe(endpoint);
  });

  it('allows this computer when ypuf itself runs there', () => {
    const allowed = { isLocalAllowed: true };
    expect(endpointOf('http://localhost:9000/s3/rentals', 'rentals', allowed)).toBe(
      'http://localhost:9000/s3',
    );
    expect(endpointOf('http://files.example.com', 'rentals', allowed)).toBeNull();
  });

  it.each([
    ['https://abc123.r2.cloudflarestorage.com/rentals', 'rentals'],
    ['https://rentals.s3.us-east-2.amazonaws.com', 'rentals'],
    ['https://rentals.nyc3.digitaloceanspaces.com', 'rentals'],
    ['s3.us-west-004.backblazeb2.com', null],
    ['https://nyc3.digitaloceanspaces.com', null],
    ['not an address', null],
  ])('finds the bucket name in %s', (address, bucket) => {
    expect(bucketIn(address)).toBe(bucket);
  });
});
