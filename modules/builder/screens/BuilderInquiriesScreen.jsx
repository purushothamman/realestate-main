import React, { useState, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    Image,
    ActivityIndicator,
    StatusBar,
    Alert,
    Platform,
    RefreshControl,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
    ArrowLeft,
    Check,
    X,
    MessageSquare,
    User,
    Briefcase,
    Clock,
    MapPin,
} from 'lucide-react-native';
import { API_BASE_URL, getImageUrl, DEFAULT_PROPERTY_IMAGE, DEFAULT_PROFILE_IMAGE } from '../../../utils/api';
import { useNotifications } from '../../../context/NotificationsContext';

export default function BuilderInquiriesScreen({ navigation, onBack }) {
    const { refreshUnreadCount } = useNotifications();
    const [inquiries, setInquiries] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [processingKey, setProcessingKey] = useState(null);

    const fetchInquiries = useCallback(async ({ silent = false } = {}) => {
        try {
            if (!silent) setLoading(true);
            const token = await AsyncStorage.getItem('authToken');
            if (!token) return;

            const headers = {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json',
            };

            const [inqRes, reqRes, connRes] = await Promise.allSettled([
                fetch(`${API_BASE_URL}/inquiries/builder?status=pending`, { method: 'GET', headers }),
                fetch(`${API_BASE_URL}/property-requests/builder?status=pending`, { method: 'GET', headers }),
                fetch(`${API_BASE_URL}/builder/agent-requests?status=pending`, { method: 'GET', headers }),
            ]);

            const combined = [];

            if (inqRes.status === 'fulfilled' && inqRes.value.ok) {
                const inqData = await inqRes.value.json().catch(() => null);
                if (inqData?.success && Array.isArray(inqData.inquiries)) {
                    inqData.inquiries.forEach((inv) => {
                        combined.push({ ...inv, itemType: 'inquiry', uniqueKey: `inquiry-${inv.id}` });
                    });
                }
            }

            if (reqRes.status === 'fulfilled' && reqRes.value.ok) {
                const reqData = await reqRes.value.json().catch(() => null);
                if (reqData?.success && Array.isArray(reqData.requests)) {
                    reqData.requests.forEach((reqItem) => {
                        combined.push({ ...reqItem, itemType: 'agent_request', uniqueKey: `agent-${reqItem.id}` });
                    });
                }
            }

            if (connRes.status === 'fulfilled' && connRes.value.ok) {
                const connData = await connRes.value.json().catch(() => null);
                if (connData?.success && Array.isArray(connData.requests)) {
                    connData.requests.forEach((connItem) => {
                        combined.push({ ...connItem, itemType: 'agent_connection', uniqueKey: `conn-${connItem.id}` });
                    });
                }
            }

            combined.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
            setInquiries((prev) => {
                // Keep locally-accepted inquiries that have a View Chat button visible in this session
                const acceptedLocal = prev.filter((item) => item.itemType === 'inquiry' && item.status === 'accepted');
                const existingKeys = new Set(combined.map((item) => item.uniqueKey));
                const extras = acceptedLocal.filter((item) => !existingKeys.has(item.uniqueKey));
                return [...extras, ...combined];
            });
        } catch (err) {
            console.error('Fetch inquiries error:', err);
            if (!silent) Alert.alert('Error', 'Failed to connect to server');
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchInquiries({ silent: false });
        const interval = setInterval(() => {
            fetchInquiries({ silent: true });
            refreshUnreadCount();
        }, 12000);
        return () => clearInterval(interval);
    }, [fetchInquiries, refreshUnreadCount]);

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        await Promise.all([fetchInquiries({ silent: true }), refreshUnreadCount()]);
        setRefreshing(false);
    }, [fetchInquiries, refreshUnreadCount]);

    const handleAction = async (inquiryId, action) => {
        const key = `inquiry-${inquiryId}`;
        try {
            setProcessingKey(key);
            const token = await AsyncStorage.getItem('authToken');
            const response = await fetch(`${API_BASE_URL}/inquiries/${inquiryId}/${action}`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            });

            const data = await response.json();
            if (response.ok && data.success) {
                if (action === 'accept') {
                    setInquiries(prev => prev.map(inv =>
                        inv.uniqueKey === key ? { ...inv, status: 'accepted', chat_id: data.chat_id } : inv
                    ));
                    Alert.alert('Success', 'Inquiry accepted! You can now chat with the user.');
                } else {
                    setInquiries(prev => prev.filter(inv => inv.uniqueKey !== key));
                    Alert.alert('Success', 'Inquiry rejected');
                }
                refreshUnreadCount();
            } else {
                Alert.alert('Error', data.message || `Failed to ${action} inquiry`);
            }
        } catch (error) {
            console.error(`${action} inquiry error:`, error);
            Alert.alert('Error', `Failed to ${action} inquiry`);
        } finally {
            setProcessingKey(null);
        }
    };

    const handleAgentRequestAction = async (requestId, action) => {
        const key = `agent-${requestId}`;
        try {
            setProcessingKey(key);
            const token = await AsyncStorage.getItem('authToken');
            const response = await fetch(`${API_BASE_URL}/property-requests/${requestId}/${action}`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: action === 'reject'
                    ? JSON.stringify({ rejection_reason: 'Disapproved by builder' })
                    : undefined,
            });

            const data = await response.json();
            if (response.ok && data.success) {
                setInquiries(prev => prev.filter(inv => inv.uniqueKey !== key));
                Alert.alert(
                    'Success',
                    action === 'approve'
                        ? 'Agent property listing approved and is now active.'
                        : 'Agent request rejected.'
                );
                refreshUnreadCount();
            } else {
                Alert.alert('Error', data.message || `Failed to ${action} request`);
            }
        } catch (error) {
            console.error(`${action} agent request error:`, error);
            Alert.alert('Error', `Failed to ${action} agent request`);
        } finally {
            setProcessingKey(null);
        }
    };

    const handleConnectionRequestAction = async (requestId, action) => {
        const key = `conn-${requestId}`;
        try {
            setProcessingKey(key);
            const token = await AsyncStorage.getItem('authToken');
            const response = await fetch(`${API_BASE_URL}/builder/agent-requests/${requestId}/${action}`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            });
            const data = await response.json();
            if (response.ok && data.success) {
                setInquiries(prev => prev.filter(inv => inv.uniqueKey !== key));
                Alert.alert(
                    'Success',
                    action === 'accept'
                        ? 'Agent connection request accepted.'
                        : 'Agent connection request declined.'
                );
                refreshUnreadCount();
            } else {
                Alert.alert('Error', data.message || `Failed to ${action} request`);
            }
        } catch (error) {
            console.error(`${action} connection request error:`, error);
            Alert.alert('Error', `Failed to ${action} connection request`);
        } finally {
            setProcessingKey(null);
        }
    };

    const navigateToChat = (chatId, inquiryId) => {
        navigation.navigate('chat', { chatId, inquiryId });
    };

    if (loading) {
        return (
            <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#2D6A4F" />
                <Text style={styles.loadingText}>Loading inquiries...</Text>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <StatusBar barStyle="dark-content" />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity onPress={onBack} style={styles.backButton}>
                    <ArrowLeft size={24} color="#111827" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Pending Inquiries</Text>
                <View style={{ width: 40 }} />
            </View>

            <ScrollView
                contentContainerStyle={styles.scrollContent}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        colors={['#2D6A4F']}
                        tintColor="#2D6A4F"
                    />
                }
            >
                {inquiries.length === 0 ? (
                    <View style={styles.emptyState}>
                        <MessageSquare size={64} color="#D1D5DB" strokeWidth={1} />
                        <Text style={styles.emptyText}>No pending inquiries</Text>
                    </View>
                ) : (
                    inquiries.map((inquiry) => {
                        const isAgentReq = inquiry.itemType === 'agent_request';
                        const isAgentConn = inquiry.itemType === 'agent_connection';
                        const isBusy = processingKey === inquiry.uniqueKey;
                        const imageUrl = isAgentConn
                            ? getImageUrl(inquiry.agent_avatar) || DEFAULT_PROFILE_IMAGE
                            : isAgentReq
                                ? getImageUrl(inquiry.property_image) || DEFAULT_PROPERTY_IMAGE
                                : getImageUrl(inquiry.property_images?.[0] || inquiry.property_image) || DEFAULT_PROPERTY_IMAGE;
                        const locationLabel = isAgentConn
                            ? inquiry.agent_city || ''
                            : [inquiry.property_city, inquiry.property_state].filter(Boolean).join(', ');
                        const formattedPrice =
                            !isAgentConn && inquiry.property_price != null && inquiry.property_price !== ''
                                ? `₹${Number(inquiry.property_price).toLocaleString('en-IN')}`
                                : null;

                        return (
                            <View key={inquiry.uniqueKey} style={styles.card}>
                                <TouchableOpacity
                                    activeOpacity={isAgentReq ? 0.75 : 1}
                                    disabled={!isAgentReq}
                                    onPress={() =>
                                        isAgentReq &&
                                        navigation.navigate('builderRequestDetail', { requestId: inquiry.id })
                                    }
                                    style={styles.cardMain}
                                >
                                    <Image
                                        source={{ uri: imageUrl }}
                                        style={styles.propertyImage}
                                    />
                                    <View style={styles.cardInfo}>
                                        <View style={styles.badgeRow}>
                                            <View
                                                style={[
                                                    styles.sourceBadge,
                                                    (isAgentReq || isAgentConn) ? styles.agentBadge : styles.buyerBadge,
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.sourceBadgeText,
                                                        (isAgentReq || isAgentConn) ? styles.agentBadgeText : styles.buyerBadgeText,
                                                    ]}
                                                >
                                                    {isAgentConn ? 'Connection Request' : isAgentReq ? 'Agent Request' : 'Buyer Inquiry'}
                                                </Text>
                                            </View>
                                            {formattedPrice && (
                                                <Text style={styles.priceBadge}>{formattedPrice}</Text>
                                            )}
                                        </View>

                                        <Text style={styles.propertyTitle} numberOfLines={1}>
                                            {isAgentConn ? (inquiry.agent_name || 'Agent') : inquiry.property_title}
                                        </Text>

                                        <View style={styles.userRow}>
                                            {(isAgentReq || isAgentConn) ? (
                                                <Briefcase size={14} color="#2D6A4F" />
                                            ) : (
                                                <User size={14} color="#6B7280" />
                                            )}
                                            <Text style={styles.userName} numberOfLines={1}>
                                                {isAgentConn
                                                    ? [inquiry.professional_title || 'Real Estate Agent', inquiry.agency_name].filter(Boolean).join(' · ')
                                                    : isAgentReq
                                                        ? `${inquiry.agent_name || 'Agent'}${
                                                              inquiry.agent_phone ? ` · ${inquiry.agent_phone}` : ''
                                                          }`
                                                        : inquiry.user_name}
                                            </Text>
                                        </View>

                                        {(isAgentReq || isAgentConn) && (inquiry.agent_email || inquiry.agent_phone) ? (
                                            <Text style={styles.agentMeta} numberOfLines={1}>
                                                {[inquiry.agent_phone, inquiry.agent_email].filter(Boolean).join(' · ')}
                                            </Text>
                                        ) : null}

                                        <Text style={styles.message} numberOfLines={2}>
                                            {isAgentConn
                                                ? 'Wants to connect and work with your team'
                                                : isAgentReq
                                                    ? 'Submitted property listing for your approval'
                                                    : `"${inquiry.initial_message}"`}
                                        </Text>

                                        <View style={styles.timeRow}>
                                            <Clock size={12} color="#9CA3AF" />
                                            <Text style={styles.timeText}>
                                                {new Date(inquiry.created_at).toLocaleDateString()}
                                            </Text>
                                            {!!locationLabel && (
                                                <>
                                                    <MapPin size={12} color="#9CA3AF" style={{ marginLeft: 8 }} />
                                                    <Text style={styles.timeText} numberOfLines={1}>
                                                        {locationLabel}
                                                    </Text>
                                                </>
                                            )}
                                        </View>
                                    </View>
                                </TouchableOpacity>

                                <View style={styles.cardActions}>
                                    {!isAgentReq && !isAgentConn && inquiry.status === 'accepted' ? (
                                        <TouchableOpacity
                                            style={styles.chatButton}
                                            onPress={() => navigateToChat(inquiry.chat_id, inquiry.id)}
                                        >
                                            <MessageSquare size={18} color="#FFFFFF" />
                                            <Text style={styles.chatButtonText}>View Chat</Text>
                                        </TouchableOpacity>
                                    ) : (
                                        <>
                                            <TouchableOpacity
                                                style={styles.rejectButton}
                                                onPress={() =>
                                                    isAgentConn
                                                        ? handleConnectionRequestAction(inquiry.id, 'reject')
                                                        : isAgentReq
                                                            ? handleAgentRequestAction(inquiry.id, 'reject')
                                                            : handleAction(inquiry.id, 'reject')
                                                }
                                                disabled={isBusy}
                                            >
                                                <X size={18} color="#DC2626" />
                                                <Text style={styles.rejectButtonText}>Reject</Text>
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                                style={styles.acceptButton}
                                                onPress={() =>
                                                    isAgentConn
                                                        ? handleConnectionRequestAction(inquiry.id, 'accept')
                                                        : isAgentReq
                                                            ? handleAgentRequestAction(inquiry.id, 'approve')
                                                            : handleAction(inquiry.id, 'accept')
                                                }
                                                disabled={isBusy}
                                            >
                                                <Check size={18} color="#FFFFFF" />
                                                <Text style={styles.acceptButtonText}>
                                                    {isAgentReq ? 'Approve' : 'Accept'}
                                                </Text>
                                            </TouchableOpacity>
                                        </>
                                    )}
                                </View>
                            </View>
                        );
                    })
                )}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F9FAFB' },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: Platform.OS === 'ios' ? 60 : 40,
        paddingBottom: 16,
        backgroundColor: '#FFFFFF',
        borderBottomWidth: 1,
        borderBottomColor: '#E5E7EB',
    },
    headerTitle: { fontSize: 18, fontWeight: '700', color: '#111827' },
    backButton: { padding: 8 },
    scrollContent: { padding: 16 },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    loadingText: { marginTop: 12, color: '#6B7280' },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', marginTop: 100 },
    emptyText: { marginTop: 16, fontSize: 16, color: '#9CA3AF' },
    card: {
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        marginBottom: 16,
        padding: 16,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 3,
    },
    cardMain: { flexDirection: 'row', marginBottom: 16 },
    propertyImage: { width: 80, height: 80, borderRadius: 12 },
    cardInfo: { flex: 1, marginLeft: 16 },
    badgeRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 6,
    },
    sourceBadge: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
    },
    agentBadge: { backgroundColor: '#E8F5ED' },
    buyerBadge: { backgroundColor: '#EFF6FF' },
    sourceBadgeText: { fontSize: 11, fontWeight: '700' },
    agentBadgeText: { color: '#2D6A4F' },
    buyerBadgeText: { color: '#2563EB' },
    priceBadge: { fontSize: 13, fontWeight: '700', color: '#2D6A4F' },
    propertyTitle: { fontSize: 16, fontWeight: '700', color: '#111827', marginBottom: 4 },
    userRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
    userName: { flex: 1, fontSize: 14, color: '#4B5563', fontWeight: '500' },
    agentMeta: { fontSize: 12, color: '#6B7280', marginBottom: 4 },
    message: { fontSize: 14, color: '#6B7280', fontStyle: 'italic', marginBottom: 8 },
    timeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    timeText: { fontSize: 12, color: '#9CA3AF' },
    cardActions: { flexDirection: 'row', gap: 12 },
    acceptButton: {
        flex: 1,
        backgroundColor: '#2D6A4F',
        borderRadius: 12,
        height: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    acceptButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
    rejectButton: {
        flex: 1,
        borderWidth: 1,
        borderColor: '#E5E7EB',
        borderRadius: 12,
        height: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    rejectButtonText: { color: '#DC2626', fontSize: 14, fontWeight: '600' },
    chatButton: {
        flex: 1,
        backgroundColor: '#3B82F6',
        borderRadius: 12,
        height: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    chatButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
});
