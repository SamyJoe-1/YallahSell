const ed=require('./_ed.js');
ed('prisma/catalog/schema.prisma',[
[`  deleted_batch                                    String?            @db.Char(36)
  auth_logs                                        auth_logs[]`,`  deleted_batch                                    String?            @db.Char(36)
  /// 127 — the agency this merchant belongs to (users.agency_id).
  agency_id                                        BigInt?
  auth_logs                                        auth_logs[]`]]);
