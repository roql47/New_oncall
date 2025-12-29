import { useState, useEffect, useMemo } from 'react';
import { 
  Plus, 
  X, 
  Calendar,
  Clock,
  User,
  Building2,
  Trash2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Search,
  Copy,
  Check,
  Pencil,
  Phone,
  CheckSquare,
  Square,
  List,
  Grid3X3,
  Table,
  AlertTriangle
} from 'lucide-react';
import { useDuties } from '../hooks/useDuties';
import { useDepartments, useTimeSlots, useDoctors } from '../hooks/useSettings';

interface DutyRecord {
  id: number;
  date: string;
  department_name: string;
  time_slot: string;
  employee: string;
  duty_type: string;
  phone?: string;
  note?: string;
}

type ModalMode = 'single' | 'bulk' | 'edit' | null;
type ViewMode = 'list' | 'calendar' | 'timetable';

export default function DutyCalendar() {
  const { duties, loading, fetchDuties, createDuty, updateDuty, deleteDuty, reloadIndex, indexLoading, bulkCreate, bulkDelete } = useDuties();
  const { departments, fetchDepartments } = useDepartments();
  const { timeSlots, fetchTimeSlots } = useTimeSlots();
  const { doctors, fetchDoctors } = useDoctors();

  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState(''); // 진료과 필터
  const [selectedDates, setSelectedDates] = useState<Set<string>>(new Set());
  const [editingDuty, setEditingDuty] = useState<DutyRecord | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  
  const [form, setForm] = useState({
    date: '',
    department_name: '',
    time_slot: '',
    employee: '',
    duty_type: 'regular',
    phone: '',
    note: '',
  });

  useEffect(() => {
    fetchDepartments();
    fetchTimeSlots();
    fetchDoctors();
  }, [fetchDepartments, fetchTimeSlots, fetchDoctors]);

  useEffect(() => {
    const [year, month] = currentMonth.split('-').map(Number);
    const firstDay = new Date(year, month - 1, 1);
    const lastDay = new Date(year, month, 0);
    
    fetchDuties({
      date_from: formatDate(firstDay),
      date_to: formatDate(lastDay),
    });
  }, [currentMonth, fetchDuties]);

  const formatDate = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // 캘린더 데이터 생성 (일괄 추가용)
  const calendarData = useMemo(() => {
    const [year, month] = currentMonth.split('-').map(Number);
    
    const firstDay = new Date(year, month - 1, 1);
    const lastDay = new Date(year, month, 0);
    const startDayOfWeek = firstDay.getDay();
    
    const days: { date: Date; isCurrentMonth: boolean }[] = [];
    
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const date = new Date(year, month - 1, -i);
      days.push({ date, isCurrentMonth: false });
    }
    
    for (let i = 1; i <= lastDay.getDate(); i++) {
      const date = new Date(year, month - 1, i);
      days.push({ date, isCurrentMonth: true });
    }
    
    const remainingDays = 42 - days.length;
    for (let i = 1; i <= remainingDays; i++) {
      const date = new Date(year, month, i);
      days.push({ date, isCurrentMonth: false });
    }
    
    return days;
  }, [currentMonth]);

  const handlePrevMonth = () => {
    const [year, month] = currentMonth.split('-').map(Number);
    const newDate = new Date(year, month - 2, 1);
    setCurrentMonth(`${newDate.getFullYear()}-${String(newDate.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    const [year, month] = currentMonth.split('-').map(Number);
    const newDate = new Date(year, month, 1);
    setCurrentMonth(`${newDate.getFullYear()}-${String(newDate.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleThisMonth = () => {
    const now = new Date();
    setCurrentMonth(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  };

  const refreshDuties = () => {
    const [year, month] = currentMonth.split('-').map(Number);
    const firstDay = new Date(year, month - 1, 1);
    const lastDay = new Date(year, month, 0);
    fetchDuties({
      date_from: formatDate(firstDay),
      date_to: formatDate(lastDay),
    });
  };

  const openSingleModal = () => {
    const today = new Date();
    setForm({
      date: formatDate(today),
      department_name: departments[0]?.name || '',
      time_slot: timeSlots[0]?.name || '',
      employee: '',
      duty_type: 'regular',
      phone: '',
      note: '',
    });
    setModalMode('single');
  };

  const openBulkModal = () => {
    setForm({
      date: '',
      department_name: departments[0]?.name || '',
      time_slot: timeSlots[0]?.name || '',
      employee: '',
      duty_type: 'regular',
      phone: '',
      note: '',
    });
    setSelectedDates(new Set());
    setModalMode('bulk');
  };

  const openEditModal = (duty: DutyRecord) => {
    setEditingDuty(duty);
    setForm({
      date: duty.date,
      department_name: duty.department_name,
      time_slot: duty.time_slot,
      employee: duty.employee,
      duty_type: duty.duty_type,
      phone: duty.phone || '',
      note: duty.note || '',
    });
    setModalMode('edit');
  };

  const closeModal = () => {
    setModalMode(null);
    setSelectedDates(new Set());
    setEditingDuty(null);
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.date || !form.department_name || !form.time_slot || !form.employee) {
      alert('날짜, 진료과, 시간대, 당직자를 모두 선택해주세요.');
      return;
    }

    try {
      await createDuty(form);
      closeModal();
      alert('당직이 추가되었습니다.');
      refreshDuties();
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDuty) return;
    
    if (!form.date || !form.department_name || !form.time_slot || !form.employee) {
      alert('날짜, 진료과, 시간대, 당직자를 모두 선택해주세요.');
      return;
    }

    try {
      await updateDuty(editingDuty.id, form);
      closeModal();
      alert('당직이 수정되었습니다.');
      refreshDuties();
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const handleBulkSubmit = async () => {
    if (selectedDates.size === 0) {
      alert('날짜를 1개 이상 선택해주세요.');
      return;
    }
    if (!form.department_name || !form.time_slot || !form.employee) {
      alert('진료과, 시간대, 당직자를 모두 선택해주세요.');
      return;
    }

    try {
      const dutiesData = Array.from(selectedDates).map(date => ({
        date,
        department_name: form.department_name,
        time_slot: form.time_slot,
        employee: form.employee,
        duty_type: form.duty_type,
        phone: form.phone,
        note: form.note,
      }));

      await bulkCreate(dutiesData);
      closeModal();
      alert(`${selectedDates.size}개의 당직이 추가되었습니다.`);
      refreshDuties();
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const toggleDate = (dateStr: string) => {
    const newSet = new Set(selectedDates);
    if (newSet.has(dateStr)) {
      newSet.delete(dateStr);
    } else {
      newSet.add(dateStr);
    }
    setSelectedDates(newSet);
  };

  const handleDelete = async (id: number) => {
    if (!confirm('정말 삭제하시겠습니까?')) return;
    try {
      await deleteDuty(id);
      alert('삭제되었습니다.');
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const toggleSelectId = (id: number) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === sortedDuties.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(sortedDuties.map((d: DutyRecord) => d.id)));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) {
      alert('삭제할 항목을 선택해주세요.');
      return;
    }
    if (!confirm(`선택한 ${selectedIds.size}개의 당직을 삭제하시겠습니까?`)) return;
    
    try {
      await bulkDelete(Array.from(selectedIds));
      setSelectedIds(new Set());
      alert(`${selectedIds.size}개의 당직이 삭제되었습니다.`);
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const handleReloadIndex = async () => {
    try {
      await reloadIndex();
      alert('인덱스가 갱신되었습니다.');
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const getDutyTypeLabel = (type: string) => {
    switch (type) {
      case 'regular': return '정규';
      case 'pa': return 'PA';
      case 'oncall': return 'On Call';
      case 'backup': return '백업';
      default: return type;
    }
  };

  const getDutyTypeColor = (type: string) => {
    switch (type) {
      case 'regular': return 'bg-blue-100 text-blue-800';
      case 'pa': return 'bg-purple-100 text-purple-800';
      case 'oncall': return 'bg-orange-100 text-orange-800';
      case 'backup': return 'bg-gray-100 text-gray-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const filteredDuties = duties.filter((duty: DutyRecord) => {
    // 진료과 필터
    if (selectedDepartment && duty.department_name !== selectedDepartment) {
      return false;
    }
    // 검색어 필터
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      duty.date.includes(term) ||
      duty.department_name.toLowerCase().includes(term) ||
      duty.employee.toLowerCase().includes(term) ||
      duty.time_slot.toLowerCase().includes(term)
    );
  });

  const sortedDuties = [...filteredDuties].sort((a: DutyRecord, b: DutyRecord) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.time_slot !== b.time_slot) return a.time_slot.localeCompare(b.time_slot);
    return a.department_name.localeCompare(b.department_name);
  });

  const [year, month] = currentMonth.split('-').map(Number);
  const monthLabel = `${year}년 ${month}월`;
  const weekDays = ['일', '월', '화', '수', '목', '금', '토'];
  const today = formatDate(new Date());

  // 폼 렌더링 (단일 추가 / 수정 공용)
  const renderDutyForm = (isEdit: boolean, onSubmit: (e: React.FormEvent) => void) => (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">날짜 *</label>
        <input
          type="date"
          value={form.date}
          onChange={(e) => setForm(f => ({ ...f, date: e.target.value }))}
          className="input-field"
          required
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          <Building2 className="w-4 h-4 inline mr-1" />
          진료과 *
        </label>
        <select
          value={form.department_name}
          onChange={(e) => setForm(f => ({ 
            ...f, 
            department_name: e.target.value,
            time_slot: '', // 진료과 변경 시 초기화
            employee: ''   // 진료과 변경 시 초기화
          }))}
          className="input-field"
          required
        >
          <option value="">선택하세요</option>
          {departments.map(dept => (
            <option key={dept.id} value={dept.name}>{dept.name}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          <Clock className="w-4 h-4 inline mr-1" />
          시간대 *
        </label>
        <select
          value={form.time_slot}
          onChange={(e) => setForm(f => ({ ...f, time_slot: e.target.value }))}
          className="input-field"
          required
          disabled={!form.department_name}
        >
          <option value="">{form.department_name ? '선택하세요' : '진료과를 먼저 선택'}</option>
          {timeSlots
            .filter(ts => !ts.department || ts.department === form.department_name)
            .map(ts => (
              <option key={ts.id} value={ts.name}>{ts.name}</option>
            ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          <User className="w-4 h-4 inline mr-1" />
          당직자 *
        </label>
        <select
          value={form.employee}
          onChange={(e) => setForm(f => ({ ...f, employee: e.target.value }))}
          className="input-field"
          required
          disabled={!form.department_name}
        >
          <option value="">{form.department_name ? '선택하세요' : '진료과를 먼저 선택'}</option>
          {doctors
            .filter(doc => !doc.department || doc.department === form.department_name)
            .map(doc => (
              <option key={doc.id} value={doc.name}>
                {doc.name}{doc.department ? ` (${doc.department})` : ''}
              </option>
            ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">당직 유형</label>
        <select
          value={form.duty_type}
          onChange={(e) => setForm(f => ({ ...f, duty_type: e.target.value }))}
          className="input-field"
        >
          <option value="regular">정규 당직</option>
          <option value="pa">PA</option>
          <option value="oncall">On Call</option>
          <option value="backup">백업</option>
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          <Phone className="w-4 h-4 inline mr-1" />
          연락처
        </label>
        <input
          type="text"
          value={form.phone}
          onChange={(e) => setForm(f => ({ ...f, phone: e.target.value }))}
          placeholder="010-0000-0000"
          className="input-field"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">메모</label>
        <input
          type="text"
          value={form.note}
          onChange={(e) => setForm(f => ({ ...f, note: e.target.value }))}
          placeholder="메모 입력"
          className="input-field"
        />
      </div>

      <div className="flex gap-3 pt-2">
        <button type="button" onClick={closeModal} className="btn-secondary flex-1">
          취소
        </button>
        <button type="submit" className="btn-primary flex-1">
          {isEdit ? '수정' : '추가'}
        </button>
      </div>
    </form>
  );

  return (
    <div className="card p-6 animate-fade-in">
      {/* 헤더 */}
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Calendar className="w-6 h-6 text-primary-600" />
          당직표 관리
        </h2>
        <div className="flex items-center gap-2">
          <button
            onClick={openSingleModal}
            className="btn-primary flex items-center gap-2 text-sm"
          >
            <Plus className="w-4 h-4" />
            당직 추가
          </button>
          <button
            onClick={openBulkModal}
            className="btn-secondary flex items-center gap-2 text-sm"
          >
            <Copy className="w-4 h-4" />
            일괄 추가
          </button>
          {selectedIds.size > 0 && (
            <button
              onClick={handleBulkDelete}
              className="flex items-center gap-2 text-sm px-4 py-2 bg-red-600 text-white rounded-xl hover:bg-red-700 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              선택 삭제 ({selectedIds.size})
            </button>
          )}
          <button
            onClick={handleReloadIndex}
            disabled={indexLoading}
            className="btn-secondary flex items-center gap-2 text-sm"
          >
            <RefreshCw className={`w-4 h-4 ${indexLoading ? 'animate-spin' : ''}`} />
            {indexLoading ? '갱신 중...' : '인덱스 갱신'}
          </button>
        </div>
      </div>

      {/* 필터 영역 */}
      <div className="flex flex-wrap items-center gap-4 mb-4">
        <div className="flex items-center gap-2">
          <button
            onClick={handlePrevMonth}
            className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="font-semibold text-gray-800 min-w-[100px] text-center">
            {monthLabel}
          </span>
          <button
            onClick={handleNextMonth}
            className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <button
            onClick={handleThisMonth}
            className="px-2 py-1 text-xs font-medium text-primary-600 hover:bg-primary-50 rounded transition-colors"
          >
            이번달
          </button>
        </div>

        {/* 진료과 필터 드롭다운 */}
        <div className="relative">
          <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <select
            value={selectedDepartment}
            onChange={(e) => setSelectedDepartment(e.target.value)}
            className="input-field pl-9 py-2 text-sm min-w-[160px] appearance-none cursor-pointer"
          >
            <option value="">전체 진료과</option>
            {departments.map(dept => (
              <option key={dept.id} value={dept.name}>{dept.name}</option>
            ))}
          </select>
        </div>

        <div className="flex-1 max-w-xs">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="검색 (날짜, 당직자...)"
              className="input-field pl-9 py-2 text-sm"
            />
          </div>
        </div>

        <div className="text-sm text-gray-500">
          총 {sortedDuties.length}건
        </div>
      </div>

      {/* 뷰 모드 탭 */}
      <div className="flex gap-1 mb-4 p-1 bg-gray-100 rounded-xl w-fit">
        <button
          onClick={() => setViewMode('list')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
            viewMode === 'list' 
              ? 'bg-white text-primary-700 shadow-sm' 
              : 'text-gray-600 hover:text-gray-800'
          }`}
        >
          <List className="w-4 h-4" />
          목록
        </button>
        <button
          onClick={() => setViewMode('calendar')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
            viewMode === 'calendar' 
              ? 'bg-white text-primary-700 shadow-sm' 
              : 'text-gray-600 hover:text-gray-800'
          }`}
        >
          <Grid3X3 className="w-4 h-4" />
          캘린더
        </button>
        <button
          onClick={() => setViewMode('timetable')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
            viewMode === 'timetable' 
              ? 'bg-white text-primary-700 shadow-sm' 
              : 'text-gray-600 hover:text-gray-800'
          }`}
        >
          <Table className="w-4 h-4" />
          시간표
        </button>
      </div>

      {/* 목록 뷰 */}
      {viewMode === 'list' && (
      <div className="overflow-x-auto border border-gray-200 rounded-xl">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="px-3 py-3 w-10">
                <button
                  onClick={toggleSelectAll}
                  className="p-1 hover:bg-gray-200 rounded transition-colors"
                  title={selectedIds.size === sortedDuties.length ? '전체 해제' : '전체 선택'}
                >
                  {sortedDuties.length > 0 && selectedIds.size === sortedDuties.length ? (
                    <CheckSquare className="w-5 h-5 text-primary-600" />
                  ) : (
                    <Square className="w-5 h-5 text-gray-400" />
                  )}
                </button>
              </th>
              <th className="px-4 py-3 text-left font-semibold text-gray-700">날짜</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-700">진료과</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-700">시간대</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-700">당직자</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-700">유형</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-700">연락처</th>
              <th className="px-4 py-3 text-center font-semibold text-gray-700 w-24">관리</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-gray-500">
                  로딩 중...
                </td>
              </tr>
            ) : sortedDuties.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-gray-500">
                  {searchTerm ? '검색 결과가 없습니다.' : '등록된 당직이 없습니다.'}
                </td>
              </tr>
            ) : (
              sortedDuties.map((duty: DutyRecord) => (
                <tr key={duty.id} className={`border-b border-gray-100 hover:bg-gray-50 transition-colors ${selectedIds.has(duty.id) ? 'bg-primary-50' : ''}`}>
                  <td className="px-3 py-3">
                    <button
                      onClick={() => toggleSelectId(duty.id)}
                      className="p-1 hover:bg-gray-200 rounded transition-colors"
                    >
                      {selectedIds.has(duty.id) ? (
                        <CheckSquare className="w-5 h-5 text-primary-600" />
                      ) : (
                        <Square className="w-5 h-5 text-gray-400" />
                      )}
                    </button>
                  </td>
                  <td className="px-4 py-3 font-medium text-gray-800">{duty.date}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-gray-400" />
                      {duty.department_name}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-gray-400" />
                      {duty.time_slot}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <User className="w-4 h-4 text-gray-400" />
                      <span className="font-medium">{duty.employee}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getDutyTypeColor(duty.duty_type)}`}>
                      {getDutyTypeLabel(duty.duty_type)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-600">{duty.phone || '-'}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-center gap-1">
                      <button
                        onClick={() => openEditModal(duty)}
                        className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                        title="수정"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(duty.id)}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="삭제"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      )}

      {/* 캘린더 뷰 */}
      {viewMode === 'calendar' && (
        <div className="border border-gray-200 rounded-xl overflow-hidden">
          {!selectedDepartment ? (
            <div className="p-12 text-center">
              <Building2 className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500 font-medium">진료과를 선택해주세요</p>
              <p className="text-gray-400 text-sm mt-1">진료과를 선택하면 해당 진료과의 당직 현황을 확인할 수 있습니다.</p>
            </div>
          ) : (
            <>
              {/* 요일 헤더 */}
              <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-200">
                {weekDays.map((day, idx) => (
                  <div
                    key={day}
                    className={`text-center py-3 text-sm font-semibold ${
                      idx === 0 ? 'text-red-500' : idx === 6 ? 'text-blue-500' : 'text-gray-700'
                    }`}
                  >
                    {day}
                  </div>
                ))}
              </div>
              
              {/* 캘린더 그리드 */}
              <div className="grid grid-cols-7">
                {calendarData.map(({ date, isCurrentMonth }, idx) => {
                  const dateStr = formatDate(date);
                  const dayDuties = filteredDuties.filter((d: DutyRecord) => d.date === dateStr);
                  const isToday = dateStr === today;
                  const dayOfWeek = date.getDay();

                  return (
                    <div
                      key={idx}
                      className={`min-h-[100px] border-b border-r border-gray-100 p-2 ${
                        !isCurrentMonth ? 'bg-gray-50' : 'bg-white'
                      } ${isToday ? 'ring-2 ring-inset ring-primary-400' : ''}`}
                    >
                      <div className={`text-sm font-medium mb-1 ${
                        !isCurrentMonth 
                          ? 'text-gray-300' 
                          : dayOfWeek === 0 
                            ? 'text-red-500' 
                            : dayOfWeek === 6 
                              ? 'text-blue-500' 
                              : 'text-gray-700'
                      }`}>
                        {date.getDate()}
                      </div>
                      {isCurrentMonth && (
                        <div className="space-y-1">
                          {dayDuties.slice(0, 3).map((duty: DutyRecord) => (
                            <div 
                              key={duty.id}
                              onClick={() => openEditModal(duty)}
                              className={`text-xs px-1.5 py-0.5 rounded truncate cursor-pointer hover:opacity-80 ${getDutyTypeColor(duty.duty_type)}`}
                              title={`${duty.time_slot}: ${duty.employee}`}
                            >
                              {duty.employee}
                            </div>
                          ))}
                          {dayDuties.length > 3 && (
                            <div className="text-xs text-gray-500 pl-1">
                              +{dayDuties.length - 3}건 더
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* 시간표 뷰 - 24시간 타임라인 */}
      {viewMode === 'timetable' && (
        <div className="border border-gray-200 rounded-xl overflow-hidden">
          {!selectedDepartment ? (
            <div className="p-12 text-center">
              <Building2 className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500 font-medium">진료과를 선택해주세요</p>
              <p className="text-gray-400 text-sm mt-1">진료과를 선택하면 해당 진료과의 시간표를 확인할 수 있습니다.</p>
            </div>
          ) : (
            <div>
              {/* 06시~익일08시 타임라인 헤더 (26시간) */}
              <div>
                <div className="flex border-b border-gray-200 bg-gray-50">
                  <div className="w-20 flex-shrink-0 px-1 py-2 font-semibold text-gray-700 text-xs border-r border-gray-200">
                    날짜
                  </div>
                  <div className="flex-1 flex">
                    {/* 06시~23시 (당일) */}
                    {Array.from({ length: 18 }, (_, i) => i + 6).map(hour => (
                      <div 
                        key={hour} 
                        className={`flex-1 text-center py-2 text-[10px] font-medium border-r border-gray-100 ${
                          hour >= 8 && hour < 18 ? 'bg-blue-50 text-blue-700' : 'text-gray-500'
                        }`}
                      >
                        {hour}
                      </div>
                    ))}
                    {/* 00시~07시 (익일) */}
                    {Array.from({ length: 8 }, (_, i) => i).map(hour => (
                      <div 
                        key={`next-${hour}`} 
                        className="flex-1 text-center py-2 text-[10px] font-medium border-r border-gray-100 bg-gray-100 text-gray-500"
                      >
                        +{hour}
                      </div>
                    ))}
                  </div>
                </div>
                
                {/* 날짜별 타임라인 */}
                {calendarData
                  .filter(({ isCurrentMonth }) => isCurrentMonth)
                  .map(({ date }) => {
                    const dateStr = formatDate(date);
                    const dayOfWeek = date.getDay();
                    const isToday = dateStr === today;
                    const dayDuties = filteredDuties.filter((d: DutyRecord) => d.date === dateStr);

                    // 각 당직의 시간 정보를 timeSlots에서 가져옴
                    const dutyBars = dayDuties.map((duty: DutyRecord) => {
                      const slot = timeSlots.find(ts => ts.name === duty.time_slot);
                      if (!slot) return null;
                      
                      const startHour = parseInt(slot.start_time.split(':')[0]);
                      const endHour = parseInt(slot.end_time.split(':')[0]) || 24;
                      
                      // 야간 당직 처리 (종료 시간이 시작보다 작으면 다음날까지)
                      const isOvernight = endHour <= startHour;
                      const effectiveEnd = isOvernight ? 24 : endHour;
                      
                      return {
                        duty,
                        startHour,
                        endHour: effectiveEnd,
                        slotName: slot.name,
                      };
                    }).filter(Boolean);

                    return (
                      <div 
                        key={dateStr}
                        className={`flex border-b border-gray-100 ${isToday ? 'bg-primary-50' : 'hover:bg-gray-50'}`}
                      >
                        <div className={`w-20 flex-shrink-0 px-1 py-2 font-medium text-xs border-r border-gray-200 ${
                          isToday ? 'bg-primary-50' : 'bg-white'
                        } ${
                          dayOfWeek === 0 ? 'text-red-500' : dayOfWeek === 6 ? 'text-blue-500' : 'text-gray-800'
                        }`}>
                          {date.getMonth() + 1}/{date.getDate()}({weekDays[dayOfWeek]})
                        </div>
                        <div className="flex-1 relative h-12">
                          {/* 시간 그리드 라인 (26칸: 06~23 + 00~07) */}
                          <div className="absolute inset-0 flex">
                            {Array.from({ length: 26 }, (_, i) => (
                              <div key={i} className={`flex-1 border-r border-gray-100 ${i >= 18 ? 'bg-gray-50' : ''}`} />
                            ))}
                          </div>
                          
                          {/* 당직 바 */}
                          {dutyBars.map((bar, idx) => {
                            if (!bar) return null;
                            const { duty, startHour, endHour, slotName } = bar;
                            
                            // 06시 기준으로 위치 계산 (06시 = 0, 07시 = 1, ..., 23시 = 17, 00시 = 18, ...)
                            let adjustedStart = startHour >= 6 ? startHour - 6 : startHour + 18;
                            let adjustedEnd = endHour >= 6 ? endHour - 6 : endHour + 18;
                            
                            // 야간 당직 처리 (시작이 끝보다 크면)
                            if (adjustedEnd <= adjustedStart) {
                              adjustedEnd = 26; // 익일 08시까지
                            }
                            
                            // 범위 제한 (06시~익일08시 = 0~26)
                            if (adjustedStart < 0) adjustedStart = 0;
                            if (adjustedEnd > 26) adjustedEnd = 26;
                            
                            const left = (adjustedStart / 26) * 100;
                            const width = ((adjustedEnd - adjustedStart) / 26) * 100;
                            
                            return (
                              <div
                                key={duty.id}
                                onClick={() => openEditModal(duty)}
                                className={`absolute cursor-pointer hover:opacity-90 transition-opacity rounded px-1 py-0.5 text-[10px] font-medium truncate ${getDutyTypeColor(duty.duty_type)}`}
                                style={{
                                  left: `${left}%`,
                                  width: `${width}%`,
                                  top: `${2 + idx * 20}px`,
                                  height: '18px',
                                }}
                                title={`${slotName} (${startHour}:00~${endHour === 24 ? '00' : endHour}:00)\n${duty.employee}${duty.phone ? '\n' + duty.phone : ''}`}
                              >
                                {duty.employee}
                              </div>
                            );
                          })}
                          
                          {/* 당직 없음 표시 */}
                          {dayDuties.length === 0 && (
                            <div className="absolute inset-0 flex items-center justify-center text-gray-300 text-[10px]">
                              -
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
              
              {/* 범례 */}
              <div className="p-3 bg-gray-50 border-t border-gray-200 flex items-center gap-4 text-xs">
                <span className="text-gray-500">시간대:</span>
                <div className="flex items-center gap-1">
                  <div className="w-4 h-3 bg-blue-50 border border-blue-200 rounded" />
                  <span className="text-gray-600">업무시간 (08~18시)</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 범례 */}
      <div className="flex flex-wrap gap-4 mt-4 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">정규</span>
          <span className="text-gray-500">정규 당직</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">PA</span>
          <span className="text-gray-500">Physician Assistant</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800">On Call</span>
          <span className="text-gray-500">대기 당직</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-800">백업</span>
          <span className="text-gray-500">백업 당직</span>
        </div>
      </div>

      {/* 단일 추가 모달 */}
      {modalMode === 'single' && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md mx-4 animate-slide-up max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                <Plus className="w-5 h-5 text-primary-600" />
                당직 추가
              </h3>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>
            {renderDutyForm(false, handleSingleSubmit)}
          </div>
        </div>
      )}

      {/* 수정 모달 */}
      {modalMode === 'edit' && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md mx-4 animate-slide-up max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                <Pencil className="w-5 h-5 text-primary-600" />
                당직 수정
              </h3>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>
            {renderDutyForm(true, handleEditSubmit)}
          </div>
        </div>
      )}

      {/* 일괄 추가 모달 */}
      {modalMode === 'bulk' && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-3xl mx-4 animate-slide-up max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                <Copy className="w-5 h-5 text-primary-600" />
                일괄 추가
                {selectedDates.size > 0 && (
                  <span className="ml-2 px-2 py-0.5 bg-primary-100 text-primary-700 rounded-full text-sm">
                    {selectedDates.size}일 선택됨
                  </span>
                )}
              </h3>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* 당직 정보 입력 */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4 p-4 bg-gray-50 rounded-xl">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">진료과 *</label>
                <select
                  value={form.department_name}
                  onChange={(e) => setForm(f => ({ 
                    ...f, 
                    department_name: e.target.value,
                    time_slot: '', // 진료과 변경 시 시간대 초기화
                    employee: ''   // 진료과 변경 시 당직자 초기화
                  }))}
                  className="input-field py-2 text-sm"
                >
                  <option value="">선택</option>
                  {departments.map(dept => (
                    <option key={dept.id} value={dept.name}>{dept.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">시간대 *</label>
                <select
                  value={form.time_slot}
                  onChange={(e) => setForm(f => ({ ...f, time_slot: e.target.value }))}
                  className="input-field py-2 text-sm"
                  disabled={!form.department_name}
                >
                  <option value="">{form.department_name ? '선택' : '진료과를 먼저 선택'}</option>
                  {timeSlots
                    .filter(ts => !ts.department || ts.department === form.department_name)
                    .map(ts => (
                      <option key={ts.id} value={ts.name}>{ts.name}</option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">당직자 *</label>
                <select
                  value={form.employee}
                  onChange={(e) => setForm(f => ({ ...f, employee: e.target.value }))}
                  className="input-field py-2 text-sm"
                  disabled={!form.department_name}
                >
                  <option value="">{form.department_name ? '선택' : '진료과를 먼저 선택'}</option>
                  {doctors
                    .filter(doc => !doc.department || doc.department === form.department_name)
                    .map(doc => (
                      <option key={doc.id} value={doc.name}>{doc.name}</option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">유형</label>
                <select
                  value={form.duty_type}
                  onChange={(e) => setForm(f => ({ ...f, duty_type: e.target.value }))}
                  className="input-field py-2 text-sm"
                >
                  <option value="regular">정규</option>
                  <option value="pa">PA</option>
                  <option value="oncall">On Call</option>
                  <option value="backup">백업</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">연락처</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm(f => ({ ...f, phone: e.target.value }))}
                  placeholder="010-0000-0000"
                  className="input-field py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">메모</label>
                <input
                  type="text"
                  value={form.note}
                  onChange={(e) => setForm(f => ({ ...f, note: e.target.value }))}
                  placeholder="메모"
                  className="input-field py-2 text-sm"
                />
              </div>
            </div>

            {/* 월 네비게이션 */}
            <div className="flex items-center justify-center gap-4 mb-4">
              <button
                onClick={handlePrevMonth}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span className="font-semibold text-gray-800 text-lg">
                {monthLabel}
              </span>
              <button
                onClick={handleNextMonth}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* 요일 헤더 */}
            <div className="grid grid-cols-7 mb-2">
              {weekDays.map((day, idx) => (
                <div
                  key={day}
                  className={`text-center py-2 text-sm font-semibold ${
                    idx === 0 ? 'text-red-500' : idx === 6 ? 'text-blue-500' : 'text-gray-600'
                  }`}
                >
                  {day}
                </div>
              ))}
            </div>

            {/* 캘린더 그리드 */}
            <div className="grid grid-cols-7 gap-1 mb-4">
              {calendarData.map(({ date, isCurrentMonth }, idx) => {
                const dateStr = formatDate(date);
                const isSelected = selectedDates.has(dateStr);
                const isToday = dateStr === today;
                const dayOfWeek = date.getDay();

                return (
                  <button
                    key={idx}
                    onClick={() => isCurrentMonth && toggleDate(dateStr)}
                    disabled={!isCurrentMonth}
                    className={`
                      aspect-square flex items-center justify-center rounded-lg text-sm font-medium transition-all
                      ${!isCurrentMonth 
                        ? 'text-gray-300 cursor-not-allowed' 
                        : isSelected
                          ? 'bg-primary-600 text-white shadow-md'
                          : 'hover:bg-gray-100'
                      }
                      ${isCurrentMonth && !isSelected && dayOfWeek === 0 ? 'text-red-500' : ''}
                      ${isCurrentMonth && !isSelected && dayOfWeek === 6 ? 'text-blue-500' : ''}
                      ${isToday && !isSelected ? 'ring-2 ring-primary-300' : ''}
                    `}
                  >
                    {isSelected ? (
                      <Check className="w-5 h-5" />
                    ) : (
                      date.getDate()
                    )}
                  </button>
                );
              })}
            </div>

            {/* 선택된 날짜 표시 */}
            {selectedDates.size > 0 && (
              <div className="mb-4 p-3 bg-primary-50 rounded-lg">
                <div className="text-sm text-primary-800">
                  <span className="font-semibold">선택된 날짜:</span>{' '}
                  {Array.from(selectedDates).sort().join(', ')}
                </div>
              </div>
            )}

            {/* 버튼 */}
            <div className="flex gap-3">
              <button onClick={closeModal} className="btn-secondary flex-1">
                취소
              </button>
              <button
                onClick={handleBulkSubmit}
                disabled={selectedDates.size === 0 || !form.department_name || !form.time_slot || !form.employee}
                className="btn-primary flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {selectedDates.size}일 일괄 추가
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
