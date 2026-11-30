-- Region move: every stored file's checksum, size, type, cache setting and owner. Run on both projects and compare row by
-- row. The checksum (eTag) of a file uploaded in parts ends in "-<parts>" and differs after a copy: compare its bytes.
-- content-fingerprint.sql doesn't see any of this.
select bucket_id, name, replace(metadata ->> 'eTag', '"', '') as etag, metadata ->> 'size' as size,
       metadata ->> 'mimetype' as mimetype, metadata ->> 'cacheControl' as cache_control, owner_id
  from storage.objects order by 1, 2;
