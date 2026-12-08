import { useState } from 'react';
import { Building2, KeyRound, Plus, Users, X } from 'lucide-react';
import { HOUSEHOLD_RELATIONSHIPS, type OccupancyType } from '../types/estate';
import { FIELD_LIMITS } from '../lib/formatters';

interface HouseholdDetailsFieldsProps {
  occupancyType: OccupancyType;
  onOccupancyTypeChange: (next: OccupancyType) => void;
  householdSize: number;
  onHouseholdSizeChange: (next: number) => void;
  householdMembers: string[];
  onHouseholdMembersChange: (next: string[]) => void;
}

export function HouseholdDetailsFields({
  occupancyType,
  onOccupancyTypeChange,
  householdSize,
  onHouseholdSizeChange,
  householdMembers,
  onHouseholdMembersChange,
}: HouseholdDetailsFieldsProps) {
  const [memberName, setMemberName] = useState('');
  const [relationship, setRelationship] = useState<string>(HOUSEHOLD_RELATIONSHIPS[0]);

  const minAllowedSize = Math.max(
    FIELD_LIMITS.householdSizeMin,
    1 + householdMembers.length
  );

  const handleAddMember = () => {
    const clean = memberName.trim().slice(0, FIELD_LIMITS.householdMemberNameMax);
    if (!clean || householdMembers.length >= FIELD_LIMITS.householdMembersMaxCount) {
      return;
    }
    const entry = `${clean} (${relationship})`.slice(
      0,
      FIELD_LIMITS.householdMemberEntryMax
    );
    const nextMembers = [...householdMembers, entry];
    onHouseholdMembersChange(nextMembers);
    const nextMin = 1 + nextMembers.length;
    if (householdSize < nextMin) {
      onHouseholdSizeChange(nextMin);
    }
    setMemberName('');
  };

  const handleRemoveMember = (index: number) => {
    const nextMembers = householdMembers.filter((_, idx) => idx !== index);
    onHouseholdMembersChange(nextMembers);
  };

  return (
    <div className="space-y-4 pt-3 border-t border-neutral-100">
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1.5">
            Residency Category (Differentiate Landlord or Tenant) *
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOccupancyTypeChange('Landlord')}
              className={`flex items-start gap-2.5 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                occupancyType === 'Landlord'
                  ? 'bg-[#0F3D2E] text-white border-[#0F3D2E]'
                  : 'bg-white text-neutral-800 border-neutral-300 hover:bg-neutral-50'
              }`}
            >
              <Building2
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  occupancyType === 'Landlord' ? 'text-[#E5C158]' : 'text-[#0F3D2E]'
                }`}
              />
              <div>
                <span className="block text-xs font-semibold">Landlord</span>
                <span
                  className={`block text-[11px] ${
                    occupancyType === 'Landlord' ? 'text-emerald-100/85' : 'text-neutral-500'
                  }`}
                >
                  Property owner / homeowner
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOccupancyTypeChange('Tenant')}
              className={`flex items-start gap-2.5 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                occupancyType === 'Tenant'
                  ? 'bg-[#0F3D2E] text-white border-[#0F3D2E]'
                  : 'bg-white text-neutral-800 border-neutral-300 hover:bg-neutral-50'
              }`}
            >
              <KeyRound
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  occupancyType === 'Tenant' ? 'text-[#E5C158]' : 'text-neutral-600'
                }`}
              />
              <div>
                <span className="block text-xs font-semibold">Tenant</span>
                <span
                  className={`block text-[11px] ${
                    occupancyType === 'Tenant' ? 'text-emerald-100/85' : 'text-neutral-500'
                  }`}
                >
                  Renting / leasing occupant
                </span>
              </div>
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1.5">
            How Many Household Members Live Here (Total Occupants)? *
          </label>
          <input
            type="number"
            required
            min={minAllowedSize}
            max={FIELD_LIMITS.householdSizeMax}
            value={Math.max(minAllowedSize, householdSize)}
            onChange={(e) => {
              const parsed = Math.round(Number(e.target.value) || minAllowedSize);
              onHouseholdSizeChange(
                Math.min(FIELD_LIMITS.householdSizeMax, Math.max(minAllowedSize, parsed))
              );
            }}
            className="w-full sm:w-48 px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
          />
          <p className="text-[11px] text-neutral-500 mt-1">
            Includes primary resident + {householdMembers.length} listed{' '}
            {householdMembers.length === 1 ? 'member' : 'members'}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700">
            <Users className="w-3.5 h-3.5 text-[#0F3D2E]" />
            <span>Add Household Members (Name &amp; Relationship)</span>
          </label>
          <span className="text-[11px] font-mono-num text-neutral-500">
            {householdMembers.length}/{FIELD_LIMITS.householdMembersMaxCount}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            maxLength={FIELD_LIMITS.householdMemberNameMax}
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddMember();
              }
            }}
            placeholder="Member full name..."
            className="flex-1 px-3 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
          />
          <select
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
            aria-label="Relationship to primary resident"
            className="sm:w-44 px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
          >
            {HOUSEHOLD_RELATIONSHIPS.map((rel) => (
              <option key={rel} value={rel}>
                {rel}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={
              !memberName.trim() ||
              householdMembers.length >= FIELD_LIMITS.householdMembersMaxCount
            }
            onClick={handleAddMember}
            className="inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-semibold text-[#0F3D2E] bg-[#F6F9F7] border border-[#0F3D2E]/30 hover:bg-emerald-50 rounded-lg transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Member
          </button>
        </div>

        {householdMembers.length > 0 && (
          <ul className="divide-y divide-neutral-100 border border-neutral-200 rounded-lg bg-neutral-50/60">
            {householdMembers.map((member, idx) => (
              <li
                key={`${member}-${idx}`}
                className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
              >
                <span className="font-medium text-neutral-800">{member}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveMember(idx)}
                  aria-label={`Remove ${member}`}
                  className="p-1 text-neutral-400 hover:text-red-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
