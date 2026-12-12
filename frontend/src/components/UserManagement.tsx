import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Bell, Trash2, UserPlus, Users } from 'lucide-react';
import { createViewerUser, deleteViewerUser, getNotificationCounts, getViewerUsers } from '../api';
import type { UserRole } from '../api';
import type { ViewerUser } from '../api';
import UserNotificationPanel from './UserNotificationPanel';

// Sunucunun açıklamasını (ör. "Bu kullanıcı adı zaten kullanılıyor.") gösterir.
const errorText = (error: Error) =>
  (isAxiosError<Record<string, unknown>>(error) && error.response?.data && typeof error.response.data === 'object'
    ? Object.values(error.response.data).flat().filter(value => typeof value === 'string').join(' ')
    : '') || error.message;

export default function UserManagement() {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Exclude<UserRole, 'admin'>>('sales_representative');
  const [selectedUser, setSelectedUser] = useState<ViewerUser | null>(null);
  const usersQuery = useQuery({ queryKey: ['viewerUsers'], queryFn: getViewerUsers });
  const countsQuery = useQuery({
    queryKey: ['notificationCounts'],
    queryFn: getNotificationCounts,
    refetchInterval: 30000,
  });
  const createMutation = useMutation({
    mutationFn: () => createViewerUser(username, password, role),
    onSuccess: async () => {
      setUsername('');
      setPassword('');
      setRole('sales_representative');
      await queryClient.invalidateQueries({ queryKey: ['viewerUsers'] });
    },
  });
  const [userToDelete, setUserToDelete] = useState<ViewerUser | null>(null);
  const deleteMutation = useMutation({
    mutationFn: deleteViewerUser,
    onSuccess: async () => {
      setUserToDelete(null);
      await queryClient.invalidateQueries({ queryKey: ['viewerUsers'] });
    },
  });

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-slate-800">Kullanıcı Yönetimi</h1>
        <p className="mt-1 text-slate-500">Satış ekibi için kullanıcı hesabı oluşturun.</p>
      </div>

      <form
        onSubmit={event => {
          event.preventDefault();
          createMutation.mutate();
        }}
        className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-800"><UserPlus size={18} /> Satış ekibi kullanıcısı ekle</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">
            Rol
            <select
              value={role}
              onChange={event => setRole(event.target.value as Exclude<UserRole, 'admin'>)}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="sales_representative">Satış Temsilcisi</option>
              <option value="sales_support">Satış Destek</option>
              <option value="call_center">Çağrı Merkezi (yalnızca görüntüler)</option>
            </select>
          </label>
          <label className="text-sm font-medium text-slate-700">
            Kullanıcı adı
            <input
              required
              maxLength={150}
              autoComplete="off"
              value={username}
              onChange={event => setUsername(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            İlk parola (en az 8 karakter)
            <input
              required
              minLength={8}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
        </div>
        {createMutation.isError && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            Kullanıcı oluşturulamadı: {errorText(createMutation.error)}
          </p>
        )}
        {createMutation.isSuccess && (
          <p role="status" className="mt-3 text-sm text-green-700">Kullanıcı hesabı oluşturuldu.</p>
        )}
        <button
          type="submit"
          disabled={createMutation.isPending}
          className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {createMutation.isPending ? 'Oluşturuluyor...' : 'Hesap oluştur'}
        </button>
      </form>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-800"><Users size={18} /> Satış ekibi</h2>
        <p className="mb-4 text-sm text-slate-500">Bir kullanıcıya tıklayarak onunla ilgili bildirimleri görüntüleyin.</p>
        {usersQuery.isLoading && <p className="text-sm text-slate-500">Kullanıcılar yükleniyor...</p>}
        {usersQuery.isError && <p role="alert" className="text-sm text-red-600">Kullanıcılar yüklenemedi: {usersQuery.error.message}</p>}
        {usersQuery.data && usersQuery.data.length === 0 && <p className="text-sm text-slate-500">Henüz satış ekibi hesabı yok.</p>}
        {usersQuery.data && usersQuery.data.length > 0 && (
          <ul className="divide-y-2 divide-slate-300">
            {usersQuery.data.map(user => {
              const unreadCount = countsQuery.data?.by_user[String(user.id)] ?? 0;
              return (
                <li key={user.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedUser(user)}
                    className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-lg px-2 py-3 text-left transition-colors hover:bg-slate-50"
                  >
                    <span className="truncate font-medium text-slate-700">{user.username}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      {unreadCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                          <Bell size={12} />
                          {unreadCount}
                        </span>
                      )}
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${
                        user.role === 'sales_support'
                          ? 'bg-violet-50 text-violet-700'
                          : user.role === 'call_center'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-amber-50 text-amber-700'
                      }`}>
                        {user.role === 'sales_support' ? 'Satış Destek' : user.role === 'call_center' ? 'Çağrı Merkezi' : 'Satış Temsilcisi'}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`${user.username} kullanıcısını sil`}
                    title="Kullanıcıyı sil"
                    onClick={() => {
                      deleteMutation.reset();
                      setUserToDelete(user);
                    }}
                    className="shrink-0 rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {userToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !deleteMutation.isPending) setUserToDelete(null);
          }}
        >
          <div role="alertdialog" aria-modal="true" aria-labelledby="delete-user-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="delete-user-title" className="break-words text-xl font-bold text-slate-900">
              {userToDelete.username} silinsin mi?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Kullanıcı listeden kalkar ve bir daha giriş yapamaz. Yaptığı rezerv, kapora ve satışlar raporlarda kalır.
              Bu işlem buradan geri alınamaz.
            </p>
            {deleteMutation.isError && (
              <p role="alert" className="mt-3 text-sm text-red-600">Kullanıcı silinemedi: {errorText(deleteMutation.error)}</p>
            )}
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                autoFocus
                disabled={deleteMutation.isPending}
                onClick={() => setUserToDelete(null)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(userToDelete.id)}
                className="flex-1 rounded-lg bg-red-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleteMutation.isPending ? 'Siliniyor...' : 'Kullanıcıyı sil'}
              </button>
            </div>
          </div>
        </div>
      )}

      <UserNotificationPanel user={selectedUser} onClose={() => setSelectedUser(null)} />
    </div>
  );
}
