import type { QcDateStatus } from "./dates";

export type Shelf = {
  edition_id: number; title: string; edition_name: string; publisher: string; status: string;
  numbers: number[]; owned: number[]; upcoming: number[]; read: number[]; ordered: number[];
};
export type VolumeQc = { volume_id: number; qc_date: string | null; qc_date_status: QcDateStatus; upcoming: boolean };
