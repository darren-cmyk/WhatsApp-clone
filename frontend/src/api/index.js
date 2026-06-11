import axios from 'axios';

const BASE_URL = 'http://localhost:5000/api';
const api = axios.create({ baseURL: BASE_URL });

api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});

export const authAPI = {
    register: (username, password) => api.post('/auth/register', { username, password }),
    login: (username, password) => api.post('/auth/login', { username, password }),
    getMe: () => api.get('/auth/me'),
};

export const messageAPI = {
    getUsers: (q = '') => api.get(`/messages/users${q ? `?q=${q}` : ''}`),
    getConversations: () => api.get('/messages/conversations'),
    getChatHistory: (userId) => api.get(`/messages/chat/${userId}`),
    sendMessage: (receiver_id, content, isForwarded = false, originalSender = null) =>
        api.post('/messages/send', { receiver_id, content, is_forwarded: isForwarded, original_sender: originalSender }),
    editMessage: (messageId, content) => api.put(`/messages/${messageId}`, { content }),
    deleteMessage: (messageId) => api.delete(`/messages/${messageId}`),
};

export const groupAPI = {
    createGroup: (group_name, member_ids) => api.post('/groups', { group_name, member_ids }),
    getMyGroups: () => api.get('/groups'),
    getMembers: (groupId) => api.get(`/groups/${groupId}/members`),
    addMember: (groupId, user_id) => api.post(`/groups/${groupId}/members`, { user_id }),
    removeMember: (groupId, userId) => api.delete(`/groups/${groupId}/members/${userId}`),
    sendMessage: (groupId, content, isForwarded = false, originalSender = null) =>
        api.post(`/groups/${groupId}/messages`, { content, is_forwarded: isForwarded, original_sender: originalSender }),
    getMessages: (groupId) => api.get(`/groups/${groupId}/messages`),
};

export default api;
