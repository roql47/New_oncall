import { useState, useEffect } from 'react';
import { Plus, Pencil, Trash2, Calendar, User, Building2, X, Save, RefreshCw, Phone, Clock } from 'lucide-react';
import { useDuties } from '../hooks/useDuties';
import { useDepartments, useTimeSlots, useDoctors } from '../hooks/useSettings';
import type { DutyRecord, DutyCreateInput, DutyType } from '../types';

interface DutyManagerProps {
  onReloadIndex: () => void;
  reloading: boolean;
}

// 당직 유형
const DUTY_TYPES: { value: DutyType; label: string }[] = [
  { value: 'regular', label: '정규 당직' },
  { value: 'pa', label: 'PA' },
  { value: 'oncall', label: 'On call' },
  { value: 'backup', label: '백업' },
];

export default function DutyManager({ onReloadIndex, reloading }: DutyManagerProps) {
  const { duties, loading, error, fetchDuties, createDuty, updateDuty, deleteDuty } = useDuties();
  const { departments, fetchDepartments } = useDepartments();
  const { timeSlots, fetchTimeSlots } = useTimeSlots();
  const { doctors, fetchDoctors } = useDoctors();
  
  const [showForm, setShowForm] = useState(false);
  const [editingDuty, setEditingDuty] = useState<DutyRecord | null>(null);
  const [formData, setFormData] = useState<DutyCreateInput>({
    date: new Date().toISOString().split('T')[0],
    department_name: '',
    time_slot: '',
    employee: '',
    duty_type: 'regular',
    phone: '',
    note: '',
  });

  // 필터 상태
  const [filters, setFilters] = useState({
    date_from: '',
    date_to: '',
    department: '',
  });

  useEffect(() => {
    fetchDuties();
    fetchDepartments();
    fetchTimeSlots();
    fetchDoctors();
  }, [fetchDuties, fetchDepartments, fetchTimeSlots, fetchDoctors]);

  // 폼 초기값 설정
  useEffect(() => {
    if (departments.length > 0 && !formData.department_name) {
      setFormData(f => ({ ...f, department_name: departments[0].name }));
    }
    if (timeSlots.length > 0 && !formData.time_slot) {
      setFormData(f => ({ ...f, time_slot: timeSlots[0].name }));
    }
  }, [departments, timeSlots, formData.department_name, formData.time_slot]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.employee.trim()) {
      alert('담당자를 입력해주세요.');
      return;
    }

    try {
      if (editingDuty) {
        await updateDuty(editingDuty.id, formData);
        alert('당직이 수정되었습니다.');
      } else {
        await createDuty(formData);
        alert('당직이 추가되었습니다.');
      }
      resetForm();
    } catch {
      // 에러는 hook에서 처리됨
    }
  };

  const handleEdit = (duty: DutyRecord) => {
    setEditingDuty(duty);
    setFormData({
      date: duty.date,
      department_name: duty.department_name,
      time_slot: duty.time_slot,
      employee: duty.employee,
      duty_type: duty.duty_type,
      phone: duty.phone || '',
      note: duty.note || '',
    });
    setShowForm(true);
  };

  const handleDelete = async (id: number) => {
    if (!confirm('정말 삭제하시겠습니까?')) return;
    
    try {
      await deleteDuty(id);
      alert('당직이 삭제되었습니다.');
    } catch {
      // 에러는 hook에서 처리됨
    }
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingDuty(null);
    setFormData({
      date: new Date().toISOString().split('T')[0],
      department_name: departments[0]?.name || '',
      time_slot: timeSlots[0]?.name || '',
      employee: '',
      duty_type: 'regular',
      phone: '',
      note: '',
    });
  };

  const handleFilter = () => {
    fetchDuties(filters);
  };

  const getDutyTypeLabel = (type: DutyType) => {
    return DUTY_TYPES.find(t => t.value === type)?.label || type;
  };

  const getDutyTypeBadgeColor = (type: DutyType) => {
    switch (type) {
      case 'pa': return 'bg-blue-100 text-blue-700';
      case 'oncall': return 'bg-amber-100 text-amber-700';
      case 'backup': return 'bg-gray-100 text-gray-700';
      default: return 'bg-primary-100 text-primary-700';
    }
  };

  return (
    <div className="card p-6 animate-fade-in">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Calendar className="w-6 h-6 text-primary-600" />
          당직표 관리
        </h2>
        <div className="flex gap-2">
          <button
            onClick={onReloadIndex}
            disabled={reloading}
            className="btn-secondary flex items-center gap-2 text-sm"
          >
            <RefreshCw className={`w-4 h-4 ${reloading ? 'animate-spin' : ''}`} />
            인덱스 갱신
          </button>
          <button
            onClick={() => setShowForm(true)}
            className="btn-primary flex items-center gap-2"
          >
            <Plus className="w-5 h-5" />
            당직 추가
          </button>
        </div>
      </div>

      {/* 필터 */}
      <div className="bg-gray-50 rounded-xl p-4 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-600 mb-1">시작일</label>
            <input
              type="date"
              value={filters.date_from}
              onChange={(e) => setFilters(f => ({ ...f, date_from: e.target.value }))}
              className="input-field text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-600 mb-1">종료일</label>
            <input
              type="date"
              value={filters.date_to}
              onChange={(e) => setFilters(f => ({ ...f, date_to: e.target.value }))}
              className="input-field text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-600 mb-1">진료과</label>
            <select
              value={filters.department}
              onChange={(e) => setFilters(f => ({ ...f, department: e.target.value }))}
              className="input-field text-sm"
            >
              <option value="">전체</option>
              {departments.map(dept => (
                <option key={dept.id} value={dept.name}>{dept.name}</option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              onClick={handleFilter}
              className="btn-secondary w-full"
            >
              검색
            </button>
          </div>
        </div>
      </div>

      {/* 에러 표시 */}
      {error && (
        <div className="bg-red-50 text-red-700 p-4 rounded-xl mb-4">
          {error}
        </div>
      )}

      {/* 설정 안내 */}
      {(departments.length === 0 || timeSlots.length === 0 || doctors.length === 0) && (
        <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl mb-4">
          <p className="text-amber-700 text-sm">
            ⚠️ 설정이 완료되지 않았습니다. "설정" 탭에서 다음을 먼저 추가해주세요:
            {departments.length === 0 && <span className="block">• 진료과</span>}
            {timeSlots.length === 0 && <span className="block">• 시간대</span>}
            {doctors.length === 0 && <span className="block">• 당직의사</span>}
          </p>
        </div>
      )}

      {/* 당직 추가/수정 폼 모달 */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-lg animate-slide-up max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold text-gray-800">
                {editingDuty ? '당직 수정' : '당직 추가'}
              </h3>
              <button onClick={resetForm} className="text-gray-400 hover:text-gray-600">
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">날짜</label>
                  <input
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData(f => ({ ...f, date: e.target.value }))}
                    className="input-field"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">시간대</label>
                  <div className="relative">
                    <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <select
                      value={formData.time_slot}
                      onChange={(e) => setFormData(f => ({ ...f, time_slot: e.target.value }))}
                      className="input-field pl-10"
                      required
                    >
                      {timeSlots.length === 0 && (
                        <option value="">시간대를 먼저 등록하세요</option>
                      )}
                      {timeSlots.map(slot => (
                        <option key={slot.id} value={slot.name}>{slot.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">진료과</label>
                <div className="relative">
                  <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                  <select
                    value={formData.department_name}
                    onChange={(e) => setFormData(f => ({ ...f, department_name: e.target.value }))}
                    className="input-field pl-10"
                    required
                  >
                    {departments.length === 0 && (
                      <option value="">진료과를 먼저 등록하세요</option>
                    )}
                    {departments.map(dept => (
                      <option key={dept.id} value={dept.name}>{dept.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">담당자</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                  {doctors.length > 0 ? (
                    <select
                      value={formData.employee}
                      onChange={(e) => setFormData(f => ({ ...f, employee: e.target.value }))}
                      className="input-field pl-10"
                      required
                    >
                      <option value="">담당자 선택</option>
                      {doctors.map(doc => (
                        <option key={doc.id} value={doc.name}>
                          {doc.name}{doc.department ? ` (${doc.department})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={formData.employee}
                      onChange={(e) => setFormData(f => ({ ...f, employee: e.target.value }))}
                      placeholder="설정에서 당직의사를 먼저 등록하세요"
                      className="input-field pl-10"
                      required
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">당직 유형</label>
                  <select
                    value={formData.duty_type}
                    onChange={(e) => setFormData(f => ({ ...f, duty_type: e.target.value as DutyType }))}
                    className="input-field"
                  >
                    {DUTY_TYPES.map(type => (
                      <option key={type.value} value={type.value}>{type.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">연락처</label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      type="text"
                      value={formData.phone}
                      onChange={(e) => setFormData(f => ({ ...f, phone: e.target.value }))}
                      placeholder="010-0000-0000"
                      className="input-field pl-10"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">비고</label>
                <textarea
                  value={formData.note}
                  onChange={(e) => setFormData(f => ({ ...f, note: e.target.value }))}
                  placeholder="추가 메모사항"
                  className="input-field resize-none"
                  rows={2}
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={resetForm}
                  className="btn-secondary flex-1"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={loading || departments.length === 0 || timeSlots.length === 0 || doctors.length === 0}
                  className="btn-primary flex-1 flex items-center justify-center gap-2"
                >
                  <Save className="w-5 h-5" />
                  {editingDuty ? '수정' : '추가'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 당직 목록 */}
      <div className="overflow-x-auto">
        {loading && duties.length === 0 ? (
          <div className="text-center py-8 text-gray-500">로딩 중...</div>
        ) : duties.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            등록된 당직이 없습니다. "당직 추가" 버튼을 클릭하여 추가하세요.
          </div>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left py-3 px-4 text-sm font-semibold text-gray-600">날짜</th>
                <th className="text-left py-3 px-4 text-sm font-semibold text-gray-600">진료과</th>
                <th className="text-left py-3 px-4 text-sm font-semibold text-gray-600">시간대</th>
                <th className="text-left py-3 px-4 text-sm font-semibold text-gray-600">담당자</th>
                <th className="text-left py-3 px-4 text-sm font-semibold text-gray-600">유형</th>
                <th className="text-left py-3 px-4 text-sm font-semibold text-gray-600">연락처</th>
                <th className="text-center py-3 px-4 text-sm font-semibold text-gray-600">관리</th>
              </tr>
            </thead>
            <tbody>
              {duties.map((duty) => (
                <tr key={duty.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                  <td className="py-3 px-4 text-sm text-gray-800">{duty.date}</td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-1 bg-primary-100 text-primary-700 text-xs rounded-full">
                      {duty.department_name}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-600">{duty.time_slot}</td>
                  <td className="py-3 px-4 text-sm font-medium text-gray-800">{duty.employee}</td>
                  <td className="py-3 px-4">
                    <span className={`px-2 py-1 text-xs rounded-full ${getDutyTypeBadgeColor(duty.duty_type)}`}>
                      {getDutyTypeLabel(duty.duty_type)}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-600">{duty.phone || '-'}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-center gap-2">
                      <button
                        onClick={() => handleEdit(duty)}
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
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="mt-4 text-sm text-gray-500 text-center">
        총 {duties.length}건의 당직이 등록되어 있습니다.
        <br />
        <span className="text-primary-600">당직 추가/수정/삭제 후 "인덱스 갱신"을 클릭하면 AI 검색에 반영됩니다.</span>
      </div>
    </div>
  );
}
