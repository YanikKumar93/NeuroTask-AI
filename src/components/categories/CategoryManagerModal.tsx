import React, { useState } from 'react';
import { Check, Edit3, Filter, Plus, Trash2, X } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import type { Category } from '../../types/domain';
import { ConfirmDialog } from '../common/ConfirmDialog';

const PRESET_COLORS = [
  '#2563eb',
  '#1d4ed8',
  '#60a5fa',
  '#16a34a',
  '#15803d',
  '#4ade80',
  '#eab308',
  '#ca8a04',
  '#fde047',
];

export const CategoryManagerModal: React.FC = () => {
  const {
    categoryModalOpen,
    closeCategoryModal,
    categories,
    tasks,
    createCategory,
    updateCategory,
    deleteCategory,
    setTaskFilters,
    setActivePage,
  } = useApp();

  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(PRESET_COLORS[0]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(PRESET_COLORS[0]);
  const [errorMsg, setErrorMsg] = useState('');
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);

  if (!categoryModalOpen) return null;

  const taskCountForCategory = (catId: string) =>
    tasks.filter((t) => t.categoryId === catId).length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setErrorMsg('Category name is required.');
      return;
    }
    if (categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMsg('A category with that name already exists.');
      return;
    }
    await createCategory({ name: trimmed, color: newColor });
    setNewName('');
    setErrorMsg('');
  };

  const startEdit = (cat: Category) => {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditColor(cat.color);
    setErrorMsg('');
  };

  const saveEdit = async (id: string) => {
    const trimmed = editName.trim();
    if (!trimmed) {
      setErrorMsg('Category name cannot be empty.');
      return;
    }
    await updateCategory(id, { name: trimmed, color: editColor });
    setEditingId(null);
    setErrorMsg('');
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-modal-title"
      >
        <div className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2
                id="category-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Manage Categories
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create, customize colors, or remove task categories.
              </p>
            </div>
            <button
              type="button"
              onClick={closeCategoryModal}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close category manager"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 overflow-y-auto space-y-5">
            {errorMsg && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs dark:bg-rose-950/50 dark:border-rose-900 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            {/* Create New Category */}
            <form
              onSubmit={handleCreate}
              className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
            >
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Add New Category
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Research, Fitness, Internships"
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={newColor}
                    onChange={(e) => setNewColor(e.target.value)}
                    aria-label="Pick category color"
                    className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer p-0.5"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewColor(c)}
                    aria-label={`Select color ${c}`}
                    className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                      newColor.toLowerCase() === c.toLowerCase()
                        ? 'ring-2 ring-offset-2 ring-indigo-500 scale-110 dark:ring-offset-slate-900'
                        : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </form>

            {/* Category List */}
            <div className="space-y-2">
              {categories.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-4">No categories yet.</p>
              ) : (
                categories.map((cat) => {
                  const isEditing = editingId === cat.id;
                  const count = taskCountForCategory(cat.id);
                  return (
                    <div
                      key={cat.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                    >
                      {isEditing ? (
                        <div className="flex-1 flex flex-wrap items-center gap-2">
                          <input
                            type="color"
                            value={editColor}
                            onChange={(e) => setEditColor(e.target.value)}
                            className="w-8 h-8 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                          />
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="flex-1 min-w-[140px] px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => saveEdit(cat.id)}
                            className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                            aria-label="Save category"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 cursor-pointer"
                            aria-label="Cancel edit"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: cat.color }}
                            />
                            <span className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                              {cat.name}
                            </span>
                            <span className="text-xs text-slate-400">
                              ({count} task{count === 1 ? '' : 's'})
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setTaskFilters((prev) => ({ ...prev, categoryId: cat.id }));
                                setActivePage('tasks');
                                closeCategoryModal();
                              }}
                              title="Filter tasks by this category"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-slate-600 hover:text-indigo-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Filter className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Filter</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(cat)}
                              title="Edit category"
                              aria-label={`Edit ${cat.name}`}
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setCategoryToDelete(cat)}
                              title="Delete category"
                              aria-label={`Delete ${cat.name}`}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(categoryToDelete)}
        title="Delete category?"
        description={
          categoryToDelete
            ? `"${categoryToDelete.name}" will be deleted. Any tasks using it (${taskCountForCategory(
                categoryToDelete.id
              )}) will become Uncategorized.`
            : ''
        }
        confirmLabel="Delete Category"
        onConfirm={async () => {
          if (categoryToDelete) {
            await deleteCategory(categoryToDelete.id);
          }
          setCategoryToDelete(null);
        }}
        onCancel={() => setCategoryToDelete(null)}
      />
    </>
  );
};
