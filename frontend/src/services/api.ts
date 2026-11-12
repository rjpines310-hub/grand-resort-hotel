import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    const url: string = originalRequest?.url ?? '';
    // Auth endpoints report their own failures; visitors browsing the public site are never redirected.
    if (error.response?.status === 401 && !originalRequest._retry && !url.startsWith('/auth/')) {
      originalRequest._retry = true;
      try {
        await api.post('/auth/refresh');
        return api(originalRequest);
      } catch {
        if (window.location.pathname.startsWith('/admin')) window.location.href = '/login';
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  }
);

export const inquiryApi = {
  create: (data: any) => api.post('/inquiries', data),
  list: (params?: any) => api.get('/inquiries', { params }),
  getById: (id: string) => api.get(`/inquiries/${id}`),
  getByReference: (reference: string, email: string) => api.get(`/inquiries/reference/${reference}`, { params: { email } }),
  update: (id: string, data: any) => api.put(`/inquiries/${id}`, data),
  addMessage: (id: string, data: any) => api.post(`/inquiries/${id}/messages`, data),
  addNote: (id: string, data: any) => api.post(`/inquiries/${id}/notes`, data),
  delete: (id: string) => api.delete(`/inquiries/${id}`),
};

export const quotationApi = {
  create: (data: any) => api.post('/quotations', data),
  list: (params?: any) => api.get('/quotations', { params }),
  getById: (id: string) => api.get(`/quotations/${id}`),
  getByReference: (reference: string) => api.get(`/quotations/reference/${reference}`),
  update: (id: string, data: any) => api.put(`/quotations/${id}`, data),
  send: (id: string) => api.post(`/quotations/${id}/send`),
  revise: (id: string, data: any) => api.post(`/quotations/${id}/revise`, data),
  accept: (id: string) => api.post(`/quotations/${id}/accept`),
  decline: (id: string, reason?: string) => api.post(`/quotations/${id}/decline`, { reason }),
  generatePDF: (id: string) => api.get(`/quotations/${id}/pdf`, { responseType: 'blob' }),
  delete: (id: string) => api.delete(`/quotations/${id}`),
};

export const reservationApi = {
  quote: (data: any) => api.post('/reservations/quote', data),
  create: (data: any) => api.post('/reservations', data),
  list: (params?: any) => api.get('/reservations', { params }),
  getCalendar: (params?: any) => api.get('/reservations/calendar', { params }),
  getStats: () => api.get('/reservations/stats'),
  getById: (id: string) => api.get(`/reservations/${id}`),
  getByReference: (reference: string, email: string) => api.get(`/reservations/reference/${reference}`, { params: { email } }),
  update: (id: string, data: any) => api.put(`/reservations/${id}`, data),
  assignRoom: (id: string, data: any) => api.post(`/reservations/${id}/assign-room`, data),
  unassignRoom: (id: string, roomId: string) => api.delete(`/reservations/${id}/assign-room/${roomId}`),
  checkIn: (id: string, data: any) => api.post(`/reservations/${id}/check-in`, data),
  checkOut: (id: string, data: any) => api.post(`/reservations/${id}/check-out`, data),
  cancel: (id: string, data: any) => api.post(`/reservations/${id}/cancel`, data),
  extend: (id: string, data: any) => api.post(`/reservations/${id}/extend`, data),
  changeRoom: (id: string, data: any) => api.post(`/reservations/${id}/change-room`, data),
  addGuest: (id: string, data: any) => api.post(`/reservations/${id}/add-guest`, data),
  removeGuest: (id: string, guestId: string) => api.delete(`/reservations/${id}/remove-guest/${guestId}`),
  addNote: (id: string, data: any) => api.post(`/reservations/${id}/notes`, data),
  delete: (id: string) => api.delete(`/reservations/${id}`),
};

export const roomApi = {
  create: (data: any) => api.post('/rooms', data),
  list: (params?: any) => api.get('/rooms', { params }),
  getInventory: (params?: any) => api.get('/rooms/inventory', { params }),
  getById: (id: string) => api.get(`/rooms/${id}`),
  update: (id: string, data: any) => api.put(`/rooms/${id}`, data),
  updateStatus: (id: string, data: any) => api.put(`/rooms/${id}/status`, data),
  blockInventory: (id: string, data: any) => api.post(`/rooms/${id}/block`, data),
  unblockInventory: (id: string, blockId: string) => api.delete(`/rooms/${id}/block/${blockId}`),
  delete: (id: string) => api.delete(`/rooms/${id}`),
};

export const roomTypeApi = {
  create: (data: any) => api.post('/room-types', data),
  list: (params?: any) => api.get('/room-types', { params }),
  getById: (id: string) => api.get(`/room-types/${id}`),
  update: (id: string, data: any) => api.put(`/room-types/${id}`, data),
  delete: (id: string) => api.delete(`/room-types/${id}`),
};

export const guestApi = {
  create: (data: any) => api.post('/guests', data),
  list: (params?: any) => api.get('/guests', { params }),
  getById: (id: string) => api.get(`/guests/${id}`),
  update: (id: string, data: any) => api.put(`/guests/${id}`, data),
  addDocument: (id: string, data: any) => api.post(`/guests/${id}/documents`, data),
  removeDocument: (id: string, docId: string) => api.delete(`/guests/${id}/documents/${docId}`),
  addNote: (id: string, data: any) => api.post(`/guests/${id}/notes`, data),
  addCommunication: (id: string, data: any) => api.post(`/guests/${id}/communications`, data),
  getHistory: (id: string) => api.get(`/guests/${id}/history`),
  delete: (id: string) => api.delete(`/guests/${id}`),
};

export const dashboardApi = {
  getOverview: () => api.get('/dashboard/overview'),
  getRevenue: (params?: any) => api.get('/dashboard/revenue', { params }),
  getOccupancy: (params?: any) => api.get('/dashboard/occupancy', { params }),
  getBookingSources: (params?: any) => api.get('/dashboard/booking-sources', { params }),
  getArrivals: (params?: any) => api.get('/dashboard/arrivals', { params }),
  getDepartures: (params?: any) => api.get('/dashboard/departures', { params }),
  getInHouse: () => api.get('/dashboard/in-house'),
};

export const housekeepingApi = {
  listTasks: (params?: any) => api.get('/housekeeping/tasks', { params }),
  getTask: (id: string) => api.get(`/housekeeping/tasks/${id}`),
  createTask: (data: any) => api.post('/housekeeping/tasks', data),
  updateTask: (id: string, data: any) => api.put(`/housekeeping/tasks/${id}`, data),
  startTask: (id: string) => api.post(`/housekeeping/tasks/${id}/start`),
  completeTask: (id: string) => api.post(`/housekeeping/tasks/${id}/complete`),
  inspectTask: (id: string, data: any) => api.post(`/housekeeping/tasks/${id}/inspect`, data),
  getSchedule: (params?: any) => api.get('/housekeeping/schedule', { params }),
  listLostAndFound: (params?: any) => api.get('/housekeeping/lost-and-found', { params }),
  createLostAndFound: (data: any) => api.post('/housekeeping/lost-and-found', data),
  updateLostAndFound: (id: string, data: any) => api.put(`/housekeeping/lost-and-found/${id}`, data),
};

export const maintenanceApi = {
  listTasks: (params?: any) => api.get('/maintenance/tasks', { params }),
  getTask: (id: string) => api.get(`/maintenance/tasks/${id}`),
  createTask: (data: any) => api.post('/maintenance/tasks', data),
  updateTask: (id: string, data: any) => api.put(`/maintenance/tasks/${id}`, data),
  startTask: (id: string) => api.post(`/maintenance/tasks/${id}/start`),
  completeTask: (id: string, data: any) => api.post(`/maintenance/tasks/${id}/complete`, data),
  getCategories: () => api.get('/maintenance/categories'),
};

export const paymentApi = {
  create: (data: any) => api.post('/payments', data),
  list: (params?: any) => api.get('/payments', { params }),
  getStats: (params?: any) => api.get('/payments/stats', { params }),
  getById: (id: string) => api.get(`/payments/${id}`),
  process: (id: string) => api.post(`/payments/${id}/process`),
  complete: (id: string, data: any) => api.post(`/payments/${id}/complete`, data),
  fail: (id: string, data: any) => api.post(`/payments/${id}/fail`, data),
  refund: (id: string, data: any) => api.post(`/payments/${id}/refund`, data),
};

export const invoiceApi = {
  create: (data: any) => api.post('/invoices', data),
  list: (params?: any) => api.get('/invoices', { params }),
  getById: (id: string) => api.get(`/invoices/${id}`),
  issue: (id: string) => api.post(`/invoices/${id}/issue`),
  void: (id: string, data: any) => api.post(`/invoices/${id}/void`, data),
  generatePDF: (id: string) => api.get(`/invoices/${id}/pdf`, { responseType: 'blob' }),
};

export const restaurantApi = {
  createCategory: (data: any) => api.post('/restaurant/categories', data),
  listCategories: (params?: any) => api.get('/restaurant/categories', { params }),
  updateCategory: (id: string, data: any) => api.put(`/restaurant/categories/${id}`, data),
  deleteCategory: (id: string) => api.delete(`/restaurant/categories/${id}`),
  createItem: (data: any) => api.post('/restaurant/items', data),
  listItems: (params?: any) => api.get('/restaurant/items', { params }),
  updateItem: (id: string, data: any) => api.put(`/restaurant/items/${id}`, data),
  deleteItem: (id: string) => api.delete(`/restaurant/items/${id}`),
  createOrder: (data: any) => api.post('/restaurant/orders', data),
  listOrders: (params?: any) => api.get('/restaurant/orders', { params }),
  getOrder: (id: string) => api.get(`/restaurant/orders/${id}`),
  updateOrder: (id: string, data: any) => api.put(`/restaurant/orders/${id}`, data),
  updateOrderItemStatus: (id: string, itemId: string, data: any) => api.post(`/restaurant/orders/${id}/items/${itemId}/status`, data),
};

export const inventoryApi = {
  createCategory: (data: any) => api.post('/inventory/categories', data),
  listCategories: (params?: any) => api.get('/inventory/categories', { params }),
  updateCategory: (id: string, data: any) => api.put(`/inventory/categories/${id}`, data),
  deleteCategory: (id: string) => api.delete(`/inventory/categories/${id}`),
  createItem: (data: any) => api.post('/inventory/items', data),
  listItems: (params?: any) => api.get('/inventory/items', { params }),
  getItem: (id: string) => api.get(`/inventory/items/${id}`),
  updateItem: (id: string, data: any) => api.put(`/inventory/items/${id}`, data),
  adjustStock: (id: string, data: any) => api.post(`/inventory/items/${id}/adjust`, data),
  getMovements: (id: string, params?: any) => api.get(`/inventory/items/${id}/movements`, { params }),
  createSupplier: (data: any) => api.post('/inventory/suppliers', data),
  listSuppliers: (params?: any) => api.get('/inventory/suppliers', { params }),
  updateSupplier: (id: string, data: any) => api.put(`/inventory/suppliers/${id}`, data),
  createPurchaseOrder: (data: any) => api.post('/inventory/purchase-orders', data),
  listPurchaseOrders: (params?: any) => api.get('/inventory/purchase-orders', { params }),
  receivePurchaseOrder: (id: string, data: any) => api.post(`/inventory/purchase-orders/${id}/receive`, data),
};

export const otaApi = {
  createAccount: (data: any) => api.post('/ota/accounts', data),
  listAccounts: (params?: any) => api.get('/ota/accounts', { params }),
  getAccount: (id: string) => api.get(`/ota/accounts/${id}`),
  updateAccount: (id: string, data: any) => api.put(`/ota/accounts/${id}`, data),
  deleteAccount: (id: string) => api.delete(`/ota/accounts/${id}`),
  createRoomMapping: (id: string, data: any) => api.post(`/ota/accounts/${id}/room-mappings`, data),
  listRoomMappings: (id: string) => api.get(`/ota/accounts/${id}/room-mappings`),
  deleteRoomMapping: (id: string, mappingId: string) => api.delete(`/ota/accounts/${id}/room-mappings/${mappingId}`),
  createRateMapping: (id: string, data: any) => api.post(`/ota/accounts/${id}/rate-mappings`, data),
  listRateMappings: (id: string) => api.get(`/ota/accounts/${id}/rate-mappings`),
  deleteRateMapping: (id: string, mappingId: string) => api.delete(`/ota/accounts/${id}/rate-mappings/${mappingId}`),
  sync: (id: string, data: any) => api.post(`/ota/accounts/${id}/sync`, data),
  getSyncLogs: (id: string, params?: any) => api.get(`/ota/accounts/${id}/sync-logs`, { params }),
  listReservations: (params?: any) => api.get('/ota/reservations', { params }),
  importReservation: (id: string) => api.post(`/ota/reservations/${id}/import`),
};

export const cmsApi = {
  createContent: (data: any) => api.post('/cms/content', data),
  listContent: (params?: any) => api.get('/cms/content', { params }),
  getContent: (id: string) => api.get(`/cms/content/${id}`),
  updateContent: (id: string, data: any) => api.put(`/cms/content/${id}`, data),
  publishContent: (id: string) => api.post(`/cms/content/${id}/publish`),
  unpublishContent: (id: string) => api.post(`/cms/content/${id}/unpublish`),
  deleteContent: (id: string) => api.delete(`/cms/content/${id}`),
  getPublicContent: (propertyId: string, type: string, slug: string) => api.get(`/cms/public/${propertyId}/${type}/${slug}`),
  listPublicContent: (propertyId: string, type: string) => api.get(`/cms/public/${propertyId}/${type}`),
};

export const reportApi = {
  getRevenueReport: (params?: any) => api.get('/reports/revenue', { params }),
  getOccupancyReport: (params?: any) => api.get('/reports/occupancy', { params }),
  getReservationReport: (params?: any) => api.get('/reports/reservations', { params }),
  getCancellationReport: (params?: any) => api.get('/reports/cancellations', { params }),
  getPaymentReport: (params?: any) => api.get('/reports/payments', { params }),
  getOutstandingReport: (params?: any) => api.get('/reports/outstanding', { params }),
  getRoomPerformanceReport: (params?: any) => api.get('/reports/room-performance', { params }),
  getBookingSourceReport: (params?: any) => api.get('/reports/booking-sources', { params }),
  getGuestReport: (params?: any) => api.get('/reports/guests', { params }),
  getHousekeepingReport: (params?: any) => api.get('/reports/housekeeping', { params }),
  getMaintenanceReport: (params?: any) => api.get('/reports/maintenance', { params }),
  getInventoryReport: (params?: any) => api.get('/reports/inventory', { params }),
  getADRReport: (params?: any) => api.get('/reports/adr', { params }),
  getRevPARReport: (params?: any) => api.get('/reports/revpar', { params }),
};

export const notificationApi = {
  list: (params?: any) => api.get('/notifications', { params }),
  getUnreadCount: () => api.get('/notifications/unread-count'),
  create: (data: any) => api.post('/notifications', data),
  markAsRead: (id: string) => api.put(`/notifications/${id}/read`),
  markAllAsRead: () => api.put('/notifications/read-all'),
  listTemplates: () => api.get('/notifications/templates'),
  createTemplate: (data: any) => api.post('/notifications/templates', data),
  updateTemplate: (id: string, data: any) => api.put(`/notifications/templates/${id}`, data),
  deleteTemplate: (id: string) => api.delete(`/notifications/templates/${id}`),
};

export const settingApi = {
  list: (params?: any) => api.get('/settings', { params }),
  get: (key: string, params?: any) => api.get(`/settings/${key}`, { params }),
  update: (key: string, data: any, params?: any) => api.put(`/settings/${key}`, data, { params }),
  bulkUpdate: (settings: Record<string, string>) => api.put('/settings', { settings }),
  getPublicSettings: (propertyId: string) => api.get(`/settings/public/${propertyId}`),
};

export const promotionApi = {
  create: (data: any) => api.post('/promotions', data),
  list: (params?: any) => api.get('/promotions', { params }),
  getById: (id: string) => api.get(`/promotions/${id}`),
  update: (id: string, data: any) => api.put(`/promotions/${id}`, data),
  delete: (id: string) => api.delete(`/promotions/${id}`),
  validate: (data: any) => api.post('/promotions/validate', data),
};

export const ratePlanApi = {
  create: (data: any) => api.post('/rate-plans', data),
  list: (params?: any) => api.get('/rate-plans', { params }),
  getById: (id: string) => api.get(`/rate-plans/${id}`),
  update: (id: string, data: any) => api.put(`/rate-plans/${id}`, data),
  delete: (id: string) => api.delete(`/rate-plans/${id}`),
};

export const seasonalRateApi = {
  create: (data: any) => api.post('/seasonal-rates', data),
  list: (params?: any) => api.get('/seasonal-rates', { params }),
  getById: (id: string) => api.get(`/seasonal-rates/${id}`),
  update: (id: string, data: any) => api.put(`/seasonal-rates/${id}`, data),
  delete: (id: string) => api.delete(`/seasonal-rates/${id}`),
};

export const userApi = {
  list: (params?: any) => api.get('/users', { params }),
  getRoles: () => api.get('/users/roles'),
  getPermissions: () => api.get('/users/permissions'),
  getById: (id: string) => api.get(`/users/${id}`),
  create: (data: any) => api.post('/users', data),
  update: (id: string, data: any) => api.put(`/users/${id}`, data),
  resetPassword: (id: string, data: any) => api.put(`/users/${id}/password`, data),
  updateRolePermissions: (role: string, permissions: { resource: string; action: string }[]) => api.put(`/users/roles/${role}/permissions`, { permissions }),
  staff: (role?: string) => api.get('/users/staff', { params: { role } }),
  delete: (id: string) => api.delete(`/users/${id}`),
};
/** Guest-facing website: no authentication, no internal fields. */
export const publicApi = {
  property: () => api.get('/public/property'),
  roomTypes: () => api.get('/public/room-types'),
  roomType: (id: string) => api.get(`/public/room-types/${id}`),
  availability: (params: { checkIn: string; checkOut: string; adults?: number; children?: number; rooms?: number }) => api.get('/public/availability', { params }),
  quote: (data: { roomTypeId: string; checkIn: string; checkOut: string; rooms?: number; promotionCode?: string }) => api.post('/public/quote', data),
  offers: () => api.get('/public/offers'),
  validateOffer: (data: { code: string; roomTypeId: string; checkIn: string; checkOut: string }) => api.post('/public/offers/validate', data),
  content: (type: string) => api.get(`/public/content/${type}`),
  reviews: () => api.get('/public/reviews'),
};
