import {sql, type AnyColumn} from 'drizzle-orm';

export const positionAsc = (column: AnyColumn) => sql `${column} collate "C"`;
export const positionDesc = (column: AnyColumn) => sql `${column} collate "C" desc`;

