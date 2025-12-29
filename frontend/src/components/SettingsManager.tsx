import { useState, useEffect, useMemo } from 'react';
import { Plus, Pencil, Trash2, Settings, Building2, Clock, User, X, Save, Phone, ArrowRight, Link2, Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { useDepartments, useTimeSlots, useDoctors, usePAMappings, type Department, type TimeSlot, type Doctor, type PAMapping } from '../hooks/useSettings';

type SectionType = 'departments' | 'timeslots' | 'doctors' | 'pa-mappings';

// 시간 옵션 생성 (00:00 ~ 23:30, 30분 단위)
const generateTimeOptions = () => {
  const options: string[] = [];
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m += 30) {
      options.push(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`);
    }
  }
  return options;
};

const TIME_OPTIONS = generateTimeOptions();

export default function SettingsManager() {
  const { 
    departments, 
    loading: deptLoading, 
    fetchDepartments, 
    createDepartment, 
    updateDepartment, 
    deleteDepartment 
  } = useDepartments();
  
  const { 
    timeSlots, 
    loading: tsLoading, 
    fetchTimeSlots, 
    createTimeSlot, 
    updateTimeSlot, 
    deleteTimeSlot 
  } = useTimeSlots();

  const {
    doctors,
    loading: docLoading,
    fetchDoctors,
    createDoctor,
    updateDoctor,
    deleteDoctor
  } = useDoctors();

  const {
    mappings,
    loading: mapLoading,
    fetchMappings,
    createMapping,
    updateMapping,
    deleteMapping
  } = usePAMappings();

  const [activeSection, setActiveSection] = useState<SectionType>('departments');
  const [showDeptForm, setShowDeptForm] = useState(false);
  const [showTsForm, setShowTsForm] = useState(false);
  const [showDocForm, setShowDocForm] = useState(false);
  const [showMapForm, setShowMapForm] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [editingTs, setEditingTs] = useState<TimeSlot | null>(null);
  const [editingDoc, setEditingDoc] = useState<Doctor | null>(null);
  const [editingMap, setEditingMap] = useState<PAMapping | null>(null);
  
  // 진료과 필터 상태
  const [tsFilterDept, setTsFilterDept] = useState('');
  const [docFilterDept, setDocFilterDept] = useState('');
  const [mapFilterDept, setMapFilterDept] = useState('');

  const [deptForm, setDeptForm] = useState({ name: '', phone: '' });
  const [tsForm, setTsForm] = useState({ department: '', start_time: '08:00', end_time: '17:00' });
  const [docForm, setDocForm] = useState({ name: '', department: '', phone: '' });
  const [mapForm, setMapForm] = useState({ 
    department: '', 
    slot_name: '', // 당직의사/슬롯명 (예: DAY PA)
    mappings: [] as { professor_name: string; staff_name: string }[], // 교수 → 담당자 매핑 여러개
    phone: '' 
  });
  const [newMapping, setNewMapping] = useState({ professor_name: '', staff_name: '' }); // 새 매핑 입력용
  
  // PA 매핑 캘린더 및 선택 관련 상태
  const [mapCurrentMonth, setMapCurrentMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [mapSelectedDates, setMapSelectedDates] = useState<Set<string>>(new Set());
  const [selectedMappingIds, setSelectedMappingIds] = useState<Set<number>>(new Set());

  // 선택된 진료과에 해당하는 당직의사 필터링 (PA 매핑 폼용)
  const filteredDoctors = useMemo(() => {
    if (!mapForm.department) return doctors;
    return doctors.filter(d => d.department === mapForm.department);
  }, [doctors, mapForm.department]);

  // 시간대 목록 필터링
  const filteredTimeSlots = useMemo(() => {
    if (!tsFilterDept) return timeSlots;
    return timeSlots.filter(ts => ts.department === tsFilterDept || !ts.department);
  }, [timeSlots, tsFilterDept]);

  // 당직의사 목록 필터링
  const filteredDoctorsList = useMemo(() => {
    if (!docFilterDept) return doctors;
    return doctors.filter(d => d.department === docFilterDept);
  }, [doctors, docFilterDept]);

  // PA 매핑 목록 필터링
  const filteredMappings = useMemo(() => {
    if (!mapFilterDept) return mappings;
    return mappings.filter(m => m.department === mapFilterDept || !m.department);
  }, [mappings, mapFilterDept]);

  // 캘린더 데이터 생성
  const mapCalendarData = useMemo(() => {
    const [year, month] = mapCurrentMonth.split('-').map(Number);
    const firstDay = new Date(year, month - 1, 1);
    const lastDay = new Date(year, month, 0);
    const startDayOfWeek = firstDay.getDay();
    const days: { date: Date; isCurrentMonth: boolean }[] = [];
    
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      days.push({ date: new Date(year, month - 1, -i), isCurrentMonth: false });
    }
    for (let i = 1; i <= lastDay.getDate(); i++) {
      days.push({ date: new Date(year, month - 1, i), isCurrentMonth: true });
    }
    const remaining = 42 - days.length;
    for (let i = 1; i <= remaining; i++) {
      days.push({ date: new Date(year, month, i), isCurrentMonth: false });
    }
    return days;
  }, [mapCurrentMonth]);

  const formatDateStr = (date: Date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const handleMapPrevMonth = () => {
    const [year, month] = mapCurrentMonth.split('-').map(Number);
    const newDate = new Date(year, month - 2, 1);
    setMapCurrentMonth(`${newDate.getFullYear()}-${String(newDate.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleMapNextMonth = () => {
    const [year, month] = mapCurrentMonth.split('-').map(Number);
    const newDate = new Date(year, month, 1);
    setMapCurrentMonth(`${newDate.getFullYear()}-${String(newDate.getMonth() + 1).padStart(2, '0')}`);
  };

  const toggleMapDate = (dateStr: string) => {
    const newSet = new Set(mapSelectedDates);
    if (newSet.has(dateStr)) {
      newSet.delete(dateStr);
    } else {
      newSet.add(dateStr);
    }
    setMapSelectedDates(newSet);
  };

  // 기존 매핑에서 사용된 교수명 목록 추출
  const existingProfessors = useMemo(() => {
    const profs = new Set<string>();
    mappings.forEach(m => profs.add(m.professor_name));
    return Array.from(profs).sort();
  }, [mappings]);

  // 기존 매핑에서 사용된 담당자명 목록 추출
  const existingStaffs = useMemo(() => {
    const staffs = new Set<string>();
    mappings.forEach(m => staffs.add(m.staff_name));
    return Array.from(staffs).sort();
  }, [mappings]);

  useEffect(() => {
    fetchDepartments();
    fetchTimeSlots();
    fetchDoctors();
    fetchMappings();
  }, [fetchDepartments, fetchTimeSlots, fetchDoctors, fetchMappings]);

  // 진료과 핸들러
  const handleDeptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptForm.name.trim()) {
      alert('진료과명을 입력해주세요.');
      return;
    }

    try {
      if (editingDept) {
        await updateDepartment(editingDept.id, deptForm);
        alert('진료과가 수정되었습니다.');
      } else {
        await createDepartment(deptForm);
        alert('진료과가 추가되었습니다.');
      }
      resetDeptForm();
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const handleDeptEdit = (dept: Department) => {
    setEditingDept(dept);
    setDeptForm({ name: dept.name, phone: dept.phone || '' });
    setShowDeptForm(true);
  };

  const handleDeptDelete = async (id: number) => {
    if (!confirm('정말 삭제하시겠습니까?')) return;
    try {
      await deleteDepartment(id);
      alert('진료과가 삭제되었습니다.');
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const resetDeptForm = () => {
    setShowDeptForm(false);
    setEditingDept(null);
    setDeptForm({ name: '', phone: '' });
  };

  // 시간대 핸들러
  const handleTsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tsForm.start_time || !tsForm.end_time) {
      alert('시작시간과 종료시간을 선택해주세요.');
      return;
    }

    try {
      if (editingTs) {
        await updateTimeSlot(editingTs.id, tsForm);
        alert('시간대가 수정되었습니다.');
      } else {
        await createTimeSlot(tsForm);
        alert('시간대가 추가되었습니다.');
      }
      resetTsForm();
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const handleTsEdit = (ts: TimeSlot) => {
    setEditingTs(ts);
    setTsForm({ department: ts.department || '', start_time: ts.start_time, end_time: ts.end_time });
    setShowTsForm(true);
  };

  const handleTsDelete = async (id: number) => {
    if (!confirm('정말 삭제하시겠습니까?')) return;
    try {
      await deleteTimeSlot(id);
      alert('시간대가 삭제되었습니다.');
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const resetTsForm = () => {
    setShowTsForm(false);
    setEditingTs(null);
    setTsForm({ department: '', start_time: '08:00', end_time: '17:00' });
  };

  // 당직의사 핸들러
  const handleDocSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docForm.name.trim()) {
      alert('이름을 입력해주세요.');
      return;
    }

    try {
      if (editingDoc) {
        await updateDoctor(editingDoc.id, docForm);
        alert('당직의사가 수정되었습니다.');
      } else {
        await createDoctor(docForm);
        alert('당직의사가 추가되었습니다.');
      }
      resetDocForm();
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const handleDocEdit = (doc: Doctor) => {
    setEditingDoc(doc);
    setDocForm({ 
      name: doc.name, 
      department: doc.department || '',
      phone: doc.phone || '',
    });
    setShowDocForm(true);
  };

  const handleDocDelete = async (id: number) => {
    if (!confirm('정말 삭제하시겠습니까?')) return;
    try {
      await deleteDoctor(id);
      alert('당직의사가 삭제되었습니다.');
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const resetDocForm = () => {
    setShowDocForm(false);
    setEditingDoc(null);
    setDocForm({ name: '', department: '', phone: '' });
  };

  // PA 매핑 핸들러
  const handleMapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!mapForm.slot_name.trim()) {
      alert('당직의사를 선택해주세요.');
      return;
    }
    if (mapForm.mappings.length === 0) {
      alert('최소 하나의 교수 → 담당자 매핑을 추가해주세요.');
      return;
    }
    if (mapSelectedDates.size === 0) {
      alert('최소 하나의 날짜를 선택해주세요.');
      return;
    }

    try {
      if (editingMap) {
        // 수정 시에는 단일 매핑만
        const m = mapForm.mappings[0];
        const dateVal = Array.from(mapSelectedDates)[0] || null;
        await updateMapping(editingMap.id, {
          date: dateVal,
          department: mapForm.department,
          slot_name: mapForm.slot_name,
          professor_name: m.professor_name,
          staff_name: m.staff_name,
          phone: mapForm.phone,
        });
        alert('PA 매핑이 수정되었습니다.');
      } else {
        // 신규 생성 시 날짜 x 매핑 조합으로 생성
        let successCount = 0;
        const dates = Array.from(mapSelectedDates);
        for (const date of dates) {
          for (const m of mapForm.mappings) {
            try {
              await createMapping({
                date: date,
                department: mapForm.department,
                slot_name: mapForm.slot_name,
                professor_name: m.professor_name,
                staff_name: m.staff_name,
                phone: mapForm.phone,
              });
              successCount++;
            } catch {
              // 개별 실패는 무시 (중복 등)
            }
          }
        }
        if (successCount > 0) {
          alert(`${successCount}개의 PA 매핑이 추가되었습니다.`);
        }
      }
      resetMapForm();
      fetchMappings(); // 목록 새로고침
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const handleMapEdit = (map: PAMapping) => {
    setEditingMap(map);
    setMapForm({ 
      department: map.department || '', 
      slot_name: map.slot_name,
      mappings: [{ professor_name: map.professor_name, staff_name: map.staff_name }],
      phone: map.phone || '',
    });
    // 날짜 설정
    if (map.date) {
      setMapSelectedDates(new Set([map.date]));
      const [y, m] = map.date.split('-');
      setMapCurrentMonth(`${y}-${m}`);
    } else {
      setMapSelectedDates(new Set());
    }
    setShowMapForm(true);
  };

  const handleMapDelete = async (id: number) => {
    if (!confirm('정말 삭제하시겠습니까?')) return;
    try {
      await deleteMapping(id);
      alert('PA 매핑이 삭제되었습니다.');
    } catch {
      // 에러는 hook에서 처리
    }
  };

  const resetMapForm = () => {
    setShowMapForm(false);
    setEditingMap(null);
    setMapForm({ department: '', slot_name: '', mappings: [], phone: '' });
    setNewMapping({ professor_name: '', staff_name: '' });
    setMapSelectedDates(new Set());
  };

  // 선택된 매핑 일괄 삭제
  const handleBulkDeleteMappings = async () => {
    if (selectedMappingIds.size === 0) {
      alert('삭제할 매핑을 선택해주세요.');
      return;
    }
    if (!confirm(`선택된 ${selectedMappingIds.size}개의 매핑을 삭제하시겠습니까?`)) return;
    
    let deleteCount = 0;
    for (const id of selectedMappingIds) {
      try {
        await deleteMapping(id);
        deleteCount++;
      } catch {
        // 개별 실패 무시
      }
    }
    if (deleteCount > 0) {
      alert(`${deleteCount}개의 매핑이 삭제되었습니다.`);
      setSelectedMappingIds(new Set());
      fetchMappings();
    }
  };

  // 매핑 선택 토글
  const toggleMappingSelection = (id: number) => {
    const newSet = new Set(selectedMappingIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedMappingIds(newSet);
  };

  // 전체 선택/해제 (필터링된 목록 기준)
  const toggleAllMappings = () => {
    if (selectedMappingIds.size === filteredMappings.length && filteredMappings.length > 0) {
      setSelectedMappingIds(new Set());
    } else {
      setSelectedMappingIds(new Set(filteredMappings.map(m => m.id)));
    }
  };

  // 새 매핑 추가
  const addNewMapping = () => {
    const prof = newMapping.professor_name.trim();
    const staff = newMapping.staff_name.trim();
    if (!prof || !staff) {
      alert('교수명과 담당자를 모두 입력해주세요.');
      return;
    }
    // 중복 체크
    const exists = mapForm.mappings.some(m => m.professor_name === prof);
    if (exists) {
      alert('이미 추가된 교수입니다.');
      return;
    }
    setMapForm(f => ({ ...f, mappings: [...f.mappings, { professor_name: prof, staff_name: staff }] }));
    setNewMapping({ professor_name: '', staff_name: '' });
  };

  // 매핑 삭제
  const removeMapping = (prof: string) => {
    setMapForm(f => ({ ...f, mappings: f.mappings.filter(m => m.professor_name !== prof) }));
  };

  return (
    <div className="card p-6 animate-fade-in">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Settings className="w-6 h-6 text-primary-600" />
          설정 관리
        </h2>
      </div>

      {/* 섹션 탭 */}
      <div className="flex flex-wrap gap-2 mb-6">
        <button
          onClick={() => setActiveSection('departments')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all
            ${activeSection === 'departments' 
              ? 'bg-primary-100 text-primary-700' 
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
        >
          <Building2 className="w-4 h-4" />
          진료과
        </button>
        <button
          onClick={() => setActiveSection('timeslots')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all
            ${activeSection === 'timeslots' 
              ? 'bg-primary-100 text-primary-700' 
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
        >
          <Clock className="w-4 h-4" />
          시간대
        </button>
        <button
          onClick={() => setActiveSection('doctors')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all
            ${activeSection === 'doctors' 
              ? 'bg-primary-100 text-primary-700' 
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
        >
          <User className="w-4 h-4" />
          당직의사
        </button>
        <button
          onClick={() => setActiveSection('pa-mappings')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all
            ${activeSection === 'pa-mappings' 
              ? 'bg-green-100 text-green-700' 
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
        >
          <Link2 className="w-4 h-4" />
          PA 매핑
        </button>
      </div>

      {/* 진료과 관리 */}
      {activeSection === 'departments' && (
        <div>
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-semibold text-gray-700">진료과 목록</h3>
            <button
              onClick={() => setShowDeptForm(true)}
              className="btn-primary flex items-center gap-2 text-sm"
            >
              <Plus className="w-4 h-4" />
              진료과 추가
            </button>
          </div>

          {deptLoading && departments.length === 0 ? (
            <div className="text-center py-8 text-gray-500">로딩 중...</div>
          ) : departments.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              등록된 진료과가 없습니다.
            </div>
          ) : (
            <div className="space-y-2">
              {departments.map(dept => (
                <div key={dept.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div>
                    <span className="font-medium text-gray-800">{dept.name}</span>
                    {dept.phone && (
                      <span className="ml-2 text-sm text-gray-500">({dept.phone})</span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleDeptEdit(dept)}
                      className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDeptDelete(dept.id)}
                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 진료과 추가/수정 모달 */}
          {showDeptForm && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
              <div className="bg-white rounded-2xl p-6 w-full max-w-md mx-4 animate-slide-up">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-gray-800">
                    {editingDept ? '진료과 수정' : '진료과 추가'}
                  </h3>
                  <button onClick={resetDeptForm} className="text-gray-400 hover:text-gray-600">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <form onSubmit={handleDeptSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">진료과명 *</label>
                    <input
                      type="text"
                      value={deptForm.name}
                      onChange={(e) => setDeptForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="예: 응급의학과"
                      className="input-field"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">연락처</label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <input
                        type="tel"
                        value={deptForm.phone}
                        onChange={(e) => setDeptForm(f => ({ ...f, phone: e.target.value }))}
                        placeholder="예: 02-1234-5678"
                        className="input-field pl-10"
                      />
                    </div>
                  </div>
                  <div className="flex gap-3 pt-2">
                    <button type="button" onClick={resetDeptForm} className="btn-secondary flex-1">
                      취소
                    </button>
                    <button type="submit" className="btn-primary flex-1 flex items-center justify-center gap-2">
                      <Save className="w-4 h-4" />
                      {editingDept ? '수정' : '추가'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 시간대 관리 */}
      {activeSection === 'timeslots' && (
        <div>
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-semibold text-gray-700">시간대 목록</h3>
            <div className="flex items-center gap-3">
              {/* 진료과 필터 */}
              <div className="relative">
                <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <select
                  value={tsFilterDept}
                  onChange={(e) => setTsFilterDept(e.target.value)}
                  className="input-field pl-9 py-2 text-sm min-w-[140px]"
                >
                  <option value="">전체 진료과</option>
                  {departments.map(dept => (
                    <option key={dept.id} value={dept.name}>{dept.name}</option>
                  ))}
                </select>
              </div>
              <button
                onClick={() => setShowTsForm(true)}
                className="btn-primary flex items-center gap-2 text-sm"
              >
                <Plus className="w-4 h-4" />
                시간대 추가
              </button>
            </div>
          </div>

          {tsLoading && timeSlots.length === 0 ? (
            <div className="text-center py-8 text-gray-500">로딩 중...</div>
          ) : filteredTimeSlots.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              {tsFilterDept ? `${tsFilterDept}에 등록된 시간대가 없습니다.` : '등록된 시간대가 없습니다.'}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredTimeSlots.map(ts => (
                <div key={ts.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center gap-3">
                    <Clock className="w-5 h-5 text-primary-600" />
                    <div>
                      <span className="font-medium text-gray-800">{ts.name}</span>
                      {ts.department && (
                        <span className="ml-2 text-sm text-gray-500">({ts.department})</span>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleTsEdit(ts)}
                      className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleTsDelete(ts.id)}
                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 시간대 추가/수정 모달 */}
          {showTsForm && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
              <div className="bg-white rounded-2xl p-6 w-full max-w-md mx-4 animate-slide-up">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-gray-800">
                    {editingTs ? '시간대 수정' : '시간대 추가'}
                  </h3>
                  <button onClick={resetTsForm} className="text-gray-400 hover:text-gray-600">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <form onSubmit={handleTsSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      <Building2 className="w-4 h-4 inline mr-1" />
                      소속 진료과
                    </label>
                    <select
                      value={tsForm.department}
                      onChange={(e) => setTsForm(f => ({ ...f, department: e.target.value }))}
                      className="input-field"
                    >
                      <option value="">전체 (공통)</option>
                      {departments.map(dept => (
                        <option key={dept.id} value={dept.name}>{dept.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">시작 시간 *</label>
                      <div className="relative">
                        <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                        <select
                          value={tsForm.start_time}
                          onChange={(e) => setTsForm(f => ({ ...f, start_time: e.target.value }))}
                          className="input-field pl-10"
                          required
                        >
                          {TIME_OPTIONS.map(time => (
                            <option key={time} value={time}>{time}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">종료 시간 *</label>
                      <div className="relative">
                        <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                        <select
                          value={tsForm.end_time}
                          onChange={(e) => setTsForm(f => ({ ...f, end_time: e.target.value }))}
                          className="input-field pl-10"
                          required
                        >
                          {TIME_OPTIONS.map(time => (
                            <option key={time} value={time}>{time}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                  {/* 익일 미리보기 */}
                  {tsForm.start_time && tsForm.end_time && tsForm.end_time <= tsForm.start_time && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
                      ⏰ <strong>{tsForm.start_time} ~ 익일 {tsForm.end_time}</strong>
                      <span className="ml-2 text-amber-600">(종료시간이 시작시간보다 이르면 익일로 처리됩니다)</span>
                    </div>
                  )}
                  <div className="flex gap-3 pt-2">
                    <button type="button" onClick={resetTsForm} className="btn-secondary flex-1">
                      취소
                    </button>
                    <button type="submit" className="btn-primary flex-1 flex items-center justify-center gap-2">
                      <Save className="w-4 h-4" />
                      {editingTs ? '수정' : '추가'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 당직의사 관리 */}
      {activeSection === 'doctors' && (
        <div>
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-semibold text-gray-700">당직의사 목록</h3>
            <div className="flex items-center gap-3">
              {/* 진료과 필터 */}
              <div className="relative">
                <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <select
                  value={docFilterDept}
                  onChange={(e) => setDocFilterDept(e.target.value)}
                  className="input-field pl-9 py-2 text-sm min-w-[140px]"
                >
                  <option value="">전체 진료과</option>
                  {departments.map(dept => (
                    <option key={dept.id} value={dept.name}>{dept.name}</option>
                  ))}
                </select>
              </div>
              <button
                onClick={() => setShowDocForm(true)}
                className="btn-primary flex items-center gap-2 text-sm"
              >
                <Plus className="w-4 h-4" />
                당직의사 추가
              </button>
            </div>
          </div>

          {docLoading && doctors.length === 0 ? (
            <div className="text-center py-8 text-gray-500">로딩 중...</div>
          ) : filteredDoctorsList.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              {docFilterDept ? `${docFilterDept}에 등록된 당직의사가 없습니다.` : '등록된 당직의사가 없습니다.'}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredDoctorsList.map(doc => (
                <div key={doc.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-primary-100 rounded-full flex items-center justify-center">
                      <User className="w-5 h-5 text-primary-600" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-gray-800">{doc.name}</span>
                        {doc.department && (
                          <span className="text-sm text-gray-500">({doc.department})</span>
                        )}
                      </div>
                      {doc.phone && (
                        <div className="text-xs text-gray-500 mt-0.5">
                          <Phone className="w-3 h-3 inline mr-1" />
                          {doc.phone}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleDocEdit(doc)}
                      className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDocDelete(doc.id)}
                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 당직의사 추가/수정 모달 */}
          {showDocForm && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
              <div className="bg-white rounded-2xl p-6 w-full max-w-md mx-4 animate-slide-up">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-gray-800">
                    {editingDoc ? '당직의사 수정' : '당직의사 추가'}
                  </h3>
                  <button onClick={resetDocForm} className="text-gray-400 hover:text-gray-600">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <form onSubmit={handleDocSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">이름 *</label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <input
                        type="text"
                        value={docForm.name}
                        onChange={(e) => setDocForm(f => ({ ...f, name: e.target.value }))}
                        placeholder="예: 홍길동"
                        className="input-field pl-10"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">소속 진료과</label>
                    <div className="relative">
                      <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <select
                        value={docForm.department}
                        onChange={(e) => setDocForm(f => ({ ...f, department: e.target.value }))}
                        className="input-field pl-10"
                      >
                        <option value="">선택 안함</option>
                        {departments.map(dept => (
                          <option key={dept.id} value={dept.name}>{dept.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">연락처</label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <input
                        type="tel"
                        value={docForm.phone}
                        onChange={(e) => setDocForm(f => ({ ...f, phone: e.target.value }))}
                        placeholder="예: 010-1234-5678"
                        className="input-field pl-10"
                      />
                    </div>
                  </div>
                  <div className="flex gap-3 pt-2">
                    <button type="button" onClick={resetDocForm} className="btn-secondary flex-1">
                      취소
                    </button>
                    <button type="submit" className="btn-primary flex-1 flex items-center justify-center gap-2">
                      <Save className="w-4 h-4" />
                      {editingDoc ? '수정' : '추가'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PA 매핑 관리 */}
      {activeSection === 'pa-mappings' && (
        <div>
          <div className="flex justify-between items-center mb-4">
            <div>
              <h3 className="font-semibold text-gray-700">PA 매핑 목록</h3>
              <p className="text-sm text-gray-500 mt-1">
                당직의사 → 담당 교수 매핑
              </p>
            </div>
            <div className="flex items-center gap-3">
              {/* 진료과 필터 */}
              <div className="relative">
                <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <select
                  value={mapFilterDept}
                  onChange={(e) => setMapFilterDept(e.target.value)}
                  className="input-field pl-9 py-2 text-sm min-w-[140px]"
                >
                  <option value="">전체 진료과</option>
                  {departments.map(dept => (
                    <option key={dept.id} value={dept.name}>{dept.name}</option>
                  ))}
                </select>
              </div>
              {selectedMappingIds.size > 0 && (
                <button
                  onClick={handleBulkDeleteMappings}
                  className="btn-secondary text-red-600 flex items-center gap-2 text-sm"
                >
                  <Trash2 className="w-4 h-4" />
                  {selectedMappingIds.size}개 삭제
                </button>
              )}
              <button
                onClick={() => setShowMapForm(true)}
                className="btn-primary flex items-center gap-2 text-sm"
              >
                <Plus className="w-4 h-4" />
                PA 매핑 추가
              </button>
            </div>
          </div>

          {mapLoading && mappings.length === 0 ? (
            <div className="text-center py-8 text-gray-500">로딩 중...</div>
          ) : filteredMappings.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <Link2 className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p>{mapFilterDept ? `${mapFilterDept}에 등록된 PA 매핑이 없습니다.` : '등록된 PA 매핑이 없습니다.'}</p>
              <p className="text-xs mt-1">당직의사와 담당 교수 매핑을 추가해보세요.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {/* 전체 선택 */}
              <div className="flex items-center gap-2 p-2 bg-gray-100 rounded-lg">
                <input
                  type="checkbox"
                  checked={selectedMappingIds.size === filteredMappings.length && filteredMappings.length > 0}
                  onChange={toggleAllMappings}
                  className="w-4 h-4 rounded"
                />
                <span className="text-sm text-gray-600">전체 선택</span>
                {selectedMappingIds.size > 0 && (
                  <span className="text-sm text-gray-500">({selectedMappingIds.size}개 선택됨)</span>
                )}
              </div>
              
              {filteredMappings.map(map => (
                <div key={map.id} className={`flex items-center justify-between p-3 rounded-lg ${selectedMappingIds.has(map.id) ? 'bg-primary-50' : 'bg-gray-50'}`}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="checkbox"
                      checked={selectedMappingIds.has(map.id)}
                      onChange={() => toggleMappingSelection(map.id)}
                      className="w-4 h-4 rounded"
                    />
                    <span className="text-xs text-gray-500">{map.date || '상시'}</span>
                    {map.department && (
                      <span className="text-xs text-gray-500">[{map.department}]</span>
                    )}
                    <span className="font-medium text-gray-700">{map.slot_name}</span>
                    <span className="text-gray-400">:</span>
                    <span>{map.professor_name} 교수</span>
                    <ArrowRight className="w-4 h-4 text-gray-400" />
                    <span className="font-medium">{map.staff_name}</span>
                    {map.phone && (
                      <span className="text-sm text-gray-500">({map.phone})</span>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={() => handleMapEdit(map)}
                      className="p-1.5 text-gray-400 hover:text-gray-600"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleMapDelete(map.id)}
                      className="p-1.5 text-gray-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* PA 매핑 추가/수정 모달 */}
          {showMapForm && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
              <div className="bg-white rounded-2xl p-6 w-full max-w-3xl mx-4 animate-slide-up max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-gray-800">
                    {editingMap ? 'PA 매핑 수정' : 'PA 매핑 추가'}
                  </h3>
                  <button onClick={resetMapForm} className="text-gray-400 hover:text-gray-600">
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <form onSubmit={handleMapSubmit} className="space-y-4">
                  {/* 날짜 선택 캘린더 */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      <Calendar className="w-4 h-4 inline mr-1" />
                      날짜 선택 *
                      {mapSelectedDates.size > 0 && (
                        <span className="ml-2 text-primary-600">({mapSelectedDates.size}일 선택됨)</span>
                      )}
                    </label>
                    <div className="border rounded-lg p-3">
                      {/* 월 네비게이션 */}
                      <div className="flex items-center justify-between mb-3">
                        <button type="button" onClick={handleMapPrevMonth} className="p-1 hover:bg-gray-100 rounded">
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <span className="font-medium">{mapCurrentMonth.replace('-', '년 ')}월</span>
                        <button type="button" onClick={handleMapNextMonth} className="p-1 hover:bg-gray-100 rounded">
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </div>
                      {/* 요일 헤더 */}
                      <div className="grid grid-cols-7 gap-1 mb-1">
                        {['일', '월', '화', '수', '목', '금', '토'].map(day => (
                          <div key={day} className="text-center text-xs text-gray-500 py-1">{day}</div>
                        ))}
                      </div>
                      {/* 날짜 그리드 */}
                      <div className="grid grid-cols-7 gap-1">
                        {mapCalendarData.map(({ date, isCurrentMonth }, idx) => {
                          const dateStr = formatDateStr(date);
                          const isSelected = mapSelectedDates.has(dateStr);
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => toggleMapDate(dateStr)}
                              className={`p-2 text-sm rounded transition-all ${
                                !isCurrentMonth ? 'text-gray-300' :
                                isSelected ? 'bg-primary-600 text-white' :
                                'hover:bg-gray-100'
                              }`}
                            >
                              {date.getDate()}
                            </button>
                          );
                        })}
                      </div>
                      {/* 선택된 날짜 표시 */}
                      {mapSelectedDates.size > 0 && (
                        <div className="mt-2 pt-2 border-t text-xs text-gray-600">
                          {Array.from(mapSelectedDates).sort().join(', ')}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 진료과 선택 */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">진료과</label>
                    <div className="relative">
                      <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <select
                        value={mapForm.department}
                        onChange={(e) => setMapForm(f => ({ ...f, department: e.target.value, slot_name: '' }))}
                        className="input-field pl-10"
                      >
                        <option value="">전체 (공통)</option>
                        {departments.map(dept => (
                          <option key={dept.id} value={dept.name}>{dept.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* 당직의사 선택 */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">당직의사 *</label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <select
                        value={mapForm.slot_name}
                        onChange={(e) => setMapForm(f => ({ ...f, slot_name: e.target.value }))}
                        className="input-field pl-10"
                        required
                      >
                        <option value="">당직의사 선택...</option>
                        {filteredDoctors.map(doc => (
                          <option key={doc.id} value={doc.name}>
                            {doc.name} {doc.phone ? `(${doc.phone})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    {filteredDoctors.length === 0 && mapForm.department && (
                      <p className="text-xs text-gray-500 mt-1">
                        해당 진료과에 등록된 당직의사가 없습니다.
                      </p>
                    )}
                  </div>

                  {/* 교수 → 담당자 매핑 */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      교수 → 담당자 매핑 * <span className="text-xs font-normal text-gray-500">(여러개 추가 가능)</span>
                    </label>
                    
                    {/* 새 매핑 입력 */}
                    <div className="flex gap-2 items-center mb-2">
                      <input
                        type="text"
                        value={newMapping.professor_name}
                        onChange={(e) => setNewMapping(m => ({ ...m, professor_name: e.target.value }))}
                        placeholder="교수명"
                        className="input-field flex-1"
                        list="professor-list"
                      />
                      <datalist id="professor-list">
                        {existingProfessors.map(p => <option key={p} value={p} />)}
                      </datalist>
                      <ArrowRight className="w-5 h-5 text-gray-400 flex-shrink-0" />
                      <input
                        type="text"
                        value={newMapping.staff_name}
                        onChange={(e) => setNewMapping(m => ({ ...m, staff_name: e.target.value }))}
                        placeholder="담당자"
                        className="input-field flex-1"
                        list="staff-list"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addNewMapping();
                          }
                        }}
                      />
                      <datalist id="staff-list">
                        {existingStaffs.map(s => <option key={s} value={s} />)}
                      </datalist>
                      <button
                        type="button"
                        onClick={addNewMapping}
                        className="btn-secondary px-3 flex-shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    
                    {/* 추가된 매핑 표시 */}
                    {mapForm.mappings.length > 0 && (
                      <div className="space-y-1">
                        {mapForm.mappings.map((m, idx) => (
                          <div key={idx} className="flex items-center justify-between p-2 bg-gray-50 rounded">
                            <div className="flex items-center gap-2 text-sm">
                              <span className="font-medium">{m.professor_name} 교수</span>
                              <ArrowRight className="w-4 h-4 text-gray-400" />
                              <span>{m.staff_name}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeMapping(m.professor_name)}
                              className="p-1 text-gray-400 hover:text-red-600"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 연락처 */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">연락처</label>
                    <input
                      type="tel"
                      value={mapForm.phone}
                      onChange={(e) => setMapForm(f => ({ ...f, phone: e.target.value }))}
                      placeholder="010-0000-0000"
                      className="input-field"
                    />
                  </div>
                  
                  <div className="flex gap-3 pt-2">
                    <button type="button" onClick={resetMapForm} className="btn-secondary flex-1">
                      취소
                    </button>
                    <button type="submit" className="btn-primary flex-1 flex items-center justify-center gap-2">
                      <Save className="w-4 h-4" />
                      {editingMap ? '수정' : `${mapSelectedDates.size * mapForm.mappings.length}개 매핑 추가`}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
