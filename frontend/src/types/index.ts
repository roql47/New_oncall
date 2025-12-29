// API 응답 타입 정의

export interface Source {
  text: string;
  metadata: {
    date: string;
    time_slot?: string;
    employee: string;
    department?: string;
    department_name?: string;
    duty_type?: string;
    phone?: string;
    role?: string;
    weekday?: string;
  };
  score: number;
  faiss_score?: number;
  bm25_score?: number;
}

export interface QueryResponse {
  success: boolean;
  answer: string;
  sources: Source[];
  processing_time: number;
}

export interface StatusResponse {
  status: string;
  retriever: {
    type: string;
    status: string;
  };
  llm_model: string;
  top_k: number;
  ready: boolean;
  last_ingestion: string | null;
  total_records: number;
}

export interface ReloadResponse {
  success: boolean;
  message: string;
  records_processed?: number;
}

export interface HistoryItem {
  id: number;
  query: string;
  response: string;
  processing_time: number;
  created_at: string;
}

export interface HistoryResponse {
  history: HistoryItem[];
  count: number;
}

// 당직 관리 타입 (새 구조)
export type DutyType = 'regular' | 'pa' | 'oncall' | 'backup';

export interface DutyRecord {
  id: number;
  date: string;
  department_name: string;
  time_slot: string;
  employee: string;
  duty_type: DutyType;
  phone?: string;
  note?: string;
  created_at?: string;
  updated_at?: string;
}

export interface DutyCreateInput {
  date: string;
  department_name: string;
  time_slot: string;
  employee: string;
  duty_type: DutyType;
  phone?: string;
  note?: string;
}

export interface DutyListResponse {
  duties: DutyRecord[];
  count: number;
}

export interface DutyCreateResponse {
  success: boolean;
  message: string;
  duty: DutyRecord;
}

export interface DutyDeleteResponse {
  success: boolean;
  message: string;
}

// 스태프 역할 타입
export type StaffRole = 'doctor' | 'pa';

// 교수 타입
export interface Professor {
  id: number;
  name: string;
  department?: string;
  phone?: string;
  is_active?: boolean;
  assigned_staff?: {
    id: number;
    name: string;
    role: StaffRole;
  }[];
}

// 스태프(의사/PA) 타입
export interface Staff {
  id: number;
  name: string;
  department?: string;
  role: StaffRole;
  role_display?: string;
  phone?: string;
  is_active?: boolean;
  assigned_professors?: {
    id: number;
    name: string;
  }[];
}

// 스태프-교수 배정 타입
export interface StaffProfessorAssignment {
  id: number;
  staff_id: number;
  staff_name: string;
  staff_role?: StaffRole;
  professor_id: number;
  professor_name: string;
}

// 교수 관련 API 응답 타입
export interface ProfessorListResponse {
  professors: Professor[];
  count: number;
}

export interface ProfessorCreateInput {
  name: string;
  department?: string;
  phone?: string;
}

export interface ProfessorResponse {
  success: boolean;
  message: string;
  professor: Professor;
}

// 스태프 관련 API 응답 타입
export interface StaffListResponse {
  doctors: Staff[];
  count: number;
}

export interface StaffCreateInput {
  name: string;
  department?: string;
  role: StaffRole;
  phone?: string;
  professor_ids?: number[];
}

export interface StaffResponse {
  success: boolean;
  message: string;
  doctor: Staff;
}

// 스태프-교수 배정 관련 API 응답 타입
export interface AssignmentListResponse {
  assignments: StaffProfessorAssignment[];
  count: number;
}

export interface AssignmentCreateInput {
  staff_id: number;
  professor_id: number;
}

export interface AssignmentResponse {
  success: boolean;
  message: string;
  assignment: StaffProfessorAssignment;
}
