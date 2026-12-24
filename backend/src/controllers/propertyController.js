const pool = require("../config/db");
const fs = require("fs");
const path = require("path");
const {
    VALID_CURRENCIES,
    VALID_LISTING_TYPES,
    VALID_RENTAL_PERIODS,
    VALID_EMIRATES,
    EMIRATE_LABELS,
    VALID_COMPLETION_STATUSES,
    VALID_OWNERSHIP_TYPES,
    VALID_COMMERCIAL_SUBTYPES,
    normalizeEmirate,
    normalizeCurrency,
    parseOptionalBoolean,
    toNumericPrice,
    dedupeFeatures,
    validateFeaturesForProperty,
    parseAndValidatePropertyFields,
    resolveAndValidateViewIds,
    parseViewsJson,
} = require("../utils/uaePropertyUtils");
const { markUserInterestProfileStale } = require("../services/behaviourAnalysisService");
const { PROPERTY_SIMILARITY_CONFIG } = require("../utils/propertySimilarityConfig");
const { triggerSimilarityRefreshAfterWrite } = require("../services/propertySimilarityService");
const {
    invalidateUserRecommendationCache,
    invalidateInventoryRecommendationCache,
} = require("../utils/recommendationCache");

const VIEWS_SUBQUERY = `(
    SELECT JSON_ARRAYAGG(JSON_OBJECT('id', pvo.id, 'slug', pvo.slug, 'label', pvo.label))
    FROM property_view_mappings pvm
    JOIN property_view_options pvo ON pvo.id = pvm.view_option_id AND pvo.is_active = 1
    WHERE pvm.property_id = p.id
) AS views_json`;

// create property
exports.createProperty = async (req, res) => {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const {
            title,
            description,
            price,
            purpose,
            listing_type,
            property_type,
            property_type_id,
            address,
            city,
            state,
            pincode,
            latitude,
            longitude,
            features,
        } = req.body;

        if (!title || !String(title).trim()) {
            await connection.rollback();
            return res.status(400).json({ error: 'title is required' });
        }

        const effectiveListingType = String(listing_type || purpose || '').trim().toLowerCase();
        if (!VALID_LISTING_TYPES.includes(effectiveListingType)) {
            await connection.rollback();
            return res.status(400).json({ error: "listing_type must be 'sale' or 'rent'" });
        }

        const numericPrice = toNumericPrice(price);
        if (numericPrice === null || numericPrice < 0) {
            await connection.rollback();
            return res.status(400).json({ error: 'Valid non-negative numeric price is required' });
        }

        const resolvedTypeId = Number(property_type_id || property_type);
        if (!Number.isInteger(resolvedTypeId) || resolvedTypeId <= 0) {
            await connection.rollback();
            return res.status(400).json({ error: 'Valid property_type_id is required' });
        }

        await ensureDefaultPropertyTypes(connection);
        const [typeCheck] = await connection.query(
            'SELECT id, name, category FROM property_types WHERE id = ?',
            [resolvedTypeId]
        );
        if (!typeCheck || typeCheck.length === 0) {
            await connection.rollback();
            return res.status(400).json({ error: 'Invalid property_type_id' });
        }
        const propertyTypeName = typeCheck[0].name;

        const parsedSpecs = parseAndValidatePropertyFields(req.body, {
            isUpdate: false,
            propertyTypeName,
            listingType: effectiveListingType,
        });
        if (parsedSpecs.error) {
            await connection.rollback();
            return res.status(400).json({ error: parsedSpecs.error });
        }
        const s = parsedSpecs.values;

        const featureCheck = validateFeaturesForProperty(
            features,
            propertyTypeName,
            s.commercial_subtype
        );
        if (featureCheck.error) {
            await connection.rollback();
            return res.status(400).json({ error: featureCheck.error });
        }

        const viewCheck = await resolveAndValidateViewIds(connection, req.body);
        if (viewCheck.error) {
            await connection.rollback();
            return res.status(400).json({ error: viewCheck.error });
        }

        const effectiveCity =
            (city && String(city).trim()) ||
            (s.emirate ? EMIRATE_LABELS[s.emirate] || s.emirate : '') ||
            '';
        const effectiveState =
            (state && String(state).trim()) ||
            (s.currency_code === 'AED' ? 'UAE' : '');

        if (s.currency_code !== 'AED' && (!effectiveCity || !effectiveState)) {
            await connection.rollback();
            return res.status(400).json({ error: 'city and state are required for non-UAE listings' });
        }

        const ownerType = req.user.role;
        const ownerId = req.user.id;

        const [result] = await connection.query(
            `INSERT INTO properties
            (title, description, price, currency_code, listing_type, rental_period,
             security_deposit_aed, number_of_cheques, agency_fee_aed, property_type_id,
             area_sqft, carpet_area_sqft, built_up_area_sqft, plot_area_sqft,
             bedrooms, is_studio, maids_room, bathrooms, balconies, furnishing_status, year_built,
             floor_number, total_floors, parking_spaces, facing,
             possession_status, completion_status, handover_date, payment_plan,
             ownership_type, rera_permit_number, trakheesi_qr_url, service_charge_aed_per_sqft_year,
             commercial_subtype,
             address, emirate, community, building_name, makani_number,
             city, state, pincode, latitude, longitude,
             uploaded_by_role, uploaded_by, is_verified, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, 'active')`,
            [
                String(title).trim(),
                description ? String(description).trim() : '',
                numericPrice,
                s.currency_code || 'AED',
                effectiveListingType,
                s.rental_period,
                s.security_deposit_aed,
                s.number_of_cheques,
                s.agency_fee_aed,
                resolvedTypeId,
                s.area_sqft,
                s.carpet_area_sqft,
                s.built_up_area_sqft,
                s.plot_area_sqft,
                s.bedrooms,
                s.is_studio,
                s.maids_room,
                s.bathrooms,
                s.balconies,
                s.furnishing_status,
                s.year_built,
                s.floor_number,
                s.total_floors,
                s.parking_spaces,
                s.facing,
                s.possession_status,
                s.completion_status,
                s.handover_date,
                s.payment_plan,
                s.ownership_type,
                s.rera_permit_number,
                s.trakheesi_qr_url,
                s.service_charge_aed_per_sqft_year,
                s.commercial_subtype,
                address ? String(address).trim() : '',
                s.emirate,
                s.community,
                s.building_name,
                s.makani_number,
                effectiveCity,
                effectiveState,
                pincode || null,
                latitude ?? null,
                longitude ?? null,
                ownerType,
                ownerId,
            ]
        );

        const propertyId = result.insertId;

        if (featureCheck.present && featureCheck.features.length > 0) {
            for (const feature of featureCheck.features) {
                await connection.query(
                    `INSERT INTO property_features (property_id, feature_name, feature_value)
                     VALUES (?, ?, ?)
                     ON DUPLICATE KEY UPDATE feature_value = VALUES(feature_value)`,
                    [propertyId, feature.name, feature.value]
                );
            }
        }

        if (viewCheck.present && viewCheck.viewIds.length > 0) {
            const viewRows = viewCheck.viewIds.map((vid) => [propertyId, vid]);
            await connection.query(
                `INSERT IGNORE INTO property_view_mappings (property_id, view_option_id) VALUES ?`,
                [viewRows]
            );
        }

        await connection.commit();
        invalidateInventoryRecommendationCache();

        await triggerSimilarityRefreshAfterWrite(propertyId);

        res.status(201).json({
            success: true,
            message: "Property created. Pending verification",
            property_id: propertyId,
            currency_code: s.currency_code || 'AED',
            price: numericPrice,
            rental_period: s.rental_period,
            emirate: s.emirate,
            community: s.community,
            view_ids: viewCheck.viewIds,
        });

    } catch (err) {
        await connection.rollback();
        res.status(500).json({ error: err.message });
    } finally {
        connection.release();
    }
};

// get verified properties for admin
exports.getVerifiedProperties = async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT id, title, price, currency_code, city, state, is_verified
             FROM properties
             WHERE status IN ('active', 'sold', 'rented') AND is_verified = TRUE`
        );

        res.json(
            rows.map((r) => ({
                ...r,
                price: toNumericPrice(r.price),
                currency_code: r.currency_code || 'AED',
            }))
        );
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

const DEFAULT_PROPERTY_TYPES = [
    [1, 'Apartment', 'residential'],
    [2, 'Villa', 'residential'],
    [3, 'Plot', 'land'],
    [4, 'Commercial', 'commercial'],
];

function buildOwnerPayload(row) {
    const ownerId = row.lister_id ?? row.uploaded_by ?? null;
    const ownerRole = row.lister_role || (row.request_agent_id ? 'agent' : row.uploaded_by_role) || null;
    return {
        id: ownerId,
        name: row.lister_name || null,
        email: row.lister_email || null,
        phone: row.lister_phone || null,
        image: row.lister_image || null,
        profileImage: row.lister_image || null,
        profile_image: row.lister_image || null,
        role: ownerRole,
        type: ownerRole,
        companyName: row.builder_company_name || null,
        agencyName: row.agent_agency_name || null,
        professionalTitle: row.agent_professional_title || null,
        city: row.lister_city || null,
        experienceYears: row.lister_experience_years ?? null,
        verificationStatus: row.builder_verification_status || null,
        isVerified: Boolean(row.lister_is_verified || row.builder_verification_status === 'verified'),
    };
}

function formatPropertyTypeAndSpecs(row) {
    const typeName = row.property_type_name || null;
    const category = row.property_category || null;
    const views = parseViewsJson(row.views_json);
    const currencyCode = row.currency_code || 'AED';
    return {
        price: toNumericPrice(row.price),
        currency_code: currencyCode,
        currencyCode: currencyCode,
        rental_period: row.rental_period ?? null,
        rentalPeriod: row.rental_period ?? null,
        security_deposit_aed: toNumericPrice(row.security_deposit_aed),
        securityDepositAed: toNumericPrice(row.security_deposit_aed),
        number_of_cheques: row.number_of_cheques ?? null,
        numberOfCheques: row.number_of_cheques ?? null,
        agency_fee_aed: toNumericPrice(row.agency_fee_aed),
        agencyFeeAed: toNumericPrice(row.agency_fee_aed),
        emirate: row.emirate ?? null,
        emirateLabel: row.emirate ? EMIRATE_LABELS[row.emirate] || row.emirate : null,
        community: row.community ?? null,
        building_name: row.building_name ?? null,
        buildingName: row.building_name ?? null,
        makani_number: row.makani_number ?? null,
        makaniNumber: row.makani_number ?? null,
        property_type_id: row.property_type_id ?? null,
        propertyType: typeName ? typeName.toLowerCase() : null,
        property_type: typeName,
        propertyTypeName: typeName,
        type: typeName,
        propertyCategory: category,
        property_category: category,
        area_sqft: row.area_sqft ?? null,
        areaSqft: row.area_sqft ?? null,
        carpet_area_sqft: row.carpet_area_sqft ?? null,
        carpetAreaSqft: row.carpet_area_sqft ?? null,
        built_up_area_sqft: row.built_up_area_sqft ?? null,
        builtUpAreaSqft: row.built_up_area_sqft ?? null,
        bua_sqft: row.built_up_area_sqft ?? null,
        plot_area_sqft: row.plot_area_sqft ?? null,
        plotAreaSqft: row.plot_area_sqft ?? null,
        bedrooms: row.bedrooms ?? null,
        is_studio: row.is_studio === null || row.is_studio === undefined ? null : Boolean(row.is_studio),
        isStudio: row.is_studio === null || row.is_studio === undefined ? null : Boolean(row.is_studio),
        maids_room: row.maids_room === null || row.maids_room === undefined ? null : Boolean(row.maids_room),
        maidsRoom: row.maids_room === null || row.maids_room === undefined ? null : Boolean(row.maids_room),
        bathrooms: row.bathrooms ?? null,
        balconies: row.balconies ?? null,
        furnishing_status: row.furnishing_status ?? null,
        furnishingStatus: row.furnishing_status ?? null,
        year_built: row.year_built ?? null,
        built_year: row.year_built ?? null,
        builtYear: row.year_built ?? null,
        floor_number: row.floor_number ?? null,
        floorNumber: row.floor_number ?? null,
        total_floors: row.total_floors ?? null,
        totalFloors: row.total_floors ?? null,
        parking_spaces: row.parking_spaces ?? null,
        parkingSpaces: row.parking_spaces ?? null,
        facing: row.facing ?? null,
        possession_status: row.possession_status ?? null,
        possessionStatus: row.possession_status ?? null,
        completion_status: row.completion_status ?? null,
        completionStatus: row.completion_status ?? null,
        handover_date: row.handover_date ?? null,
        handoverDate: row.handover_date ?? null,
        payment_plan: row.payment_plan ?? null,
        paymentPlan: row.payment_plan ?? null,
        ownership_type: row.ownership_type ?? null,
        ownershipType: row.ownership_type ?? null,
        rera_permit_number: row.rera_permit_number ?? null,
        reraPermitNumber: row.rera_permit_number ?? null,
        trakheesi_qr_url: row.trakheesi_qr_url ?? null,
        trakheesiQrUrl: row.trakheesi_qr_url ?? null,
        service_charge_aed_per_sqft_year: toNumericPrice(row.service_charge_aed_per_sqft_year),
        serviceChargeAedPerSqftYear: toNumericPrice(row.service_charge_aed_per_sqft_year),
        commercial_subtype: row.commercial_subtype ?? null,
        commercialSubtype: row.commercial_subtype ?? null,
        views,
        view_ids: views.map((v) => Number(v.id)),
    };
}

async function ensureDefaultPropertyTypes(connection) {
    const [rows] = await connection.query("SELECT COUNT(*) AS count FROM property_types");
    if ((rows[0]?.count || 0) === 0) {
        for (const [id, name, category] of DEFAULT_PROPERTY_TYPES) {
            await connection.query(
                "INSERT IGNORE INTO property_types (id, name, category, is_active) VALUES (?, ?, ?, 1)",
                [id, name, category]
            );
        }
    }
}

// GET /api/properties/types
exports.getPropertyTypes = async (req, res) => {
    try {
        await ensureDefaultPropertyTypes(pool);
        const [rows] = await pool.query(
            `SELECT id, name, category, is_active
             FROM property_types
             WHERE is_active = 1
             ORDER BY id ASC`
        );
        res.json({
            success: true,
            propertyTypes: rows,
            types: rows,
        });
    } catch (err) {
        console.error("getPropertyTypes error:", err);
        res.status(500).json({
            success: false,
            message: "Failed to fetch property types",
            error: err.message,
        });
    }
};

// GET /api/properties/views — Active UAE Property View options (separate from user analytics table `property_views`)
exports.getPropertyViewOptions = async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT id, slug, label, is_active
             FROM property_view_options
             WHERE is_active = 1
             ORDER BY id ASC`
        );
        res.json({
            success: true,
            views: rows,
            viewOptions: rows,
        });
    } catch (err) {
        console.error("getPropertyViewOptions error:", err);
        res.status(500).json({
            success: false,
            message: "Failed to fetch property view options",
            error: err.message,
        });
    }
};

// Add Property (with transaction for multi-table insertion)
exports.addProperty = async (req, res) => {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const {
            title,
            description,
            price,
            listing_type,
            property_type_id,
            builder_id, // required when agent adds property (on behalf of builder)
            address,
            city,
            state,
            pincode,
            latitude,
            longitude,
            images = [],
            features = [],
            documents = {}
        } = req.body;

        // Basic required fields (city/state are auto-filled from emirate for UAE listings)
        if (!title || !description || price === undefined || price === null || price === '' || !listing_type || !property_type_id || !address) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                message: 'Missing required fields: title, description, price, listing_type, property_type_id, address'
            });
        }

        const normalizedListingType = String(listing_type).trim().toLowerCase();
        if (!VALID_LISTING_TYPES.includes(normalizedListingType)) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                message: "Invalid listing_type. Allowed values: 'sale', 'rent'"
            });
        }

        const parsedPrice = toNumericPrice(price);
        if (parsedPrice === null || parsedPrice < 0) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                message: 'Invalid price value'
            });
        }

        const parsedTypeId = Number(property_type_id);
        if (!Number.isInteger(parsedTypeId) || parsedTypeId <= 0) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                message: 'Invalid property_type_id'
            });
        }

        // Ensure default property_types exist and resolve authoritative type name BEFORE spec/feature validation
        await ensureDefaultPropertyTypes(connection);
        const [typeRows] = await connection.query(
            'SELECT id, name, category FROM property_types WHERE id = ?',
            [parsedTypeId]
        );
        if (!typeRows || typeRows.length === 0) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                message: 'Selected property type does not exist'
            });
        }
        const propertyTypeName = typeRows[0].name;

        const parsedSpecs = parseAndValidatePropertyFields(req.body, {
            isUpdate: false,
            propertyTypeName,
            listingType: normalizedListingType,
        });
        if (parsedSpecs.error) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                message: parsedSpecs.error
            });
        }
        const specs = parsedSpecs.values;

        const featureCheck = validateFeaturesForProperty(
            features,
            propertyTypeName,
            specs.commercial_subtype
        );
        if (featureCheck.error) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                message: featureCheck.error
            });
        }

        const viewCheck = await resolveAndValidateViewIds(connection, req.body);
        if (viewCheck.error) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                message: viewCheck.error
            });
        }

        const effectiveCurrency = specs.currency_code || 'AED';
        const effectiveCity =
            (city && String(city).trim()) ||
            (specs.emirate ? EMIRATE_LABELS[specs.emirate] || specs.emirate : '') ||
            '';
        const effectiveState =
            (state && String(state).trim()) ||
            (effectiveCurrency === 'AED' ? 'UAE' : '');

        if (effectiveCurrency !== 'AED' && (!effectiveCity || !effectiveState)) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                message: 'Missing required fields: city and state are required for non-UAE listings'
            });
        }

        // Get authenticated user
        const uploaded_by = req.user?.id;
        const uploaded_by_role = req.user?.role;

        if (!uploaded_by || !uploaded_by_role) {
            await connection.rollback();
            return res.status(401).json({
                success: false,
                message: 'User authentication required'
            });
        }

        // Verify user role is builder or agent
        if (uploaded_by_role !== 'builder' && uploaded_by_role !== 'agent') {
            await connection.rollback();
            return res.status(403).json({
                success: false,
                message: 'Only builders and agents can add properties'
            });
        }

        // Agent flow: property must be created as BLOCKED and linked to a builder
        // We treat the selected builder as the property "owner" (uploaded_by), so the existing
        // builder dashboards / inquiry logic that expects uploaded_by=builder continues to work.
        let propertyOwnerId = uploaded_by;
        let propertyOwnerRole = uploaded_by_role;
        let propertyStatus = 'active';
        let agentIdForRequest = null;
        let builderIdForRequest = null;

        if (uploaded_by_role === 'agent') {
            if (!builder_id) {
                await connection.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'builder_id is required when an agent adds a property'
                });
            }

            const autoForHiringBuilder = !!req.body.auto_for_hiring_builder;

            // Validate builder exists and is a builder
            const [builderRows] = await connection.query(
                "SELECT id FROM users WHERE id = ? AND role = 'builder' AND is_blocked = FALSE",
                [builder_id]
            );

            if (!builderRows || builderRows.length === 0) {
                await connection.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Selected builder not found or not eligible'
                });
            }

            propertyOwnerId = builder_id;
            propertyOwnerRole = 'builder';

            // If this builder has formally hired the agent, and the flag is set,
            // auto-approve: property is active immediately, no manual approval step.
            if (autoForHiringBuilder) {
                const [relRows] = await connection.query(
                    "SELECT id FROM builder_agents WHERE builder_id = ? AND agent_id = ? AND status = 'active'",
                    [builder_id, uploaded_by]
                );

                if (relRows && relRows.length > 0) {
                    propertyStatus = 'active';
                    agentIdForRequest = uploaded_by;
                    builderIdForRequest = builder_id;
                } else {
                    // Fallback to normal approval flow if not actually hired
                    propertyStatus = 'blocked';
                    agentIdForRequest = uploaded_by;
                    builderIdForRequest = builder_id;
                }
            } else {
                // Original behaviour: needs builder approval
                propertyStatus = 'blocked';
                agentIdForRequest = uploaded_by;
                builderIdForRequest = builder_id;
            }
        }

        // 1. Insert into properties table (BUA in built_up_area_sqft, Plot Area in plot_area_sqft; area_sqft independent)
        const [propertyResult] = await connection.query(
            `INSERT INTO properties 
       (title, description, price, currency_code, listing_type, rental_period,
        security_deposit_aed, number_of_cheques, agency_fee_aed,
        property_type_id, address, emirate, community, building_name, makani_number,
        city, state, pincode, latitude, longitude,
        area_sqft, carpet_area_sqft, built_up_area_sqft, plot_area_sqft,
        bedrooms, is_studio, maids_room, bathrooms, balconies, furnishing_status, year_built,
        floor_number, total_floors, parking_spaces, facing,
        possession_status, completion_status, handover_date, payment_plan,
        ownership_type, rera_permit_number, trakheesi_qr_url, service_charge_aed_per_sqft_year,
        commercial_subtype, uploaded_by, uploaded_by_role, is_verified, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, ?)`,
            [
                String(title).trim(),
                String(description).trim(),
                parsedPrice,
                effectiveCurrency,
                normalizedListingType,
                specs.rental_period,
                specs.security_deposit_aed,
                specs.number_of_cheques,
                specs.agency_fee_aed,
                parsedTypeId,
                String(address).trim(),
                specs.emirate,
                specs.community,
                specs.building_name,
                specs.makani_number,
                effectiveCity,
                effectiveState,
                pincode || null,
                latitude ?? null,
                longitude ?? null,
                specs.area_sqft,
                specs.carpet_area_sqft,
                specs.built_up_area_sqft,
                specs.plot_area_sqft,
                specs.bedrooms,
                specs.is_studio,
                specs.maids_room,
                specs.bathrooms,
                specs.balconies,
                specs.furnishing_status,
                specs.year_built,
                specs.floor_number,
                specs.total_floors,
                specs.parking_spaces,
                specs.facing,
                specs.possession_status,
                specs.completion_status,
                specs.handover_date,
                specs.payment_plan,
                specs.ownership_type,
                specs.rera_permit_number,
                specs.trakheesi_qr_url,
                specs.service_charge_aed_per_sqft_year,
                specs.commercial_subtype,
                propertyOwnerId,
                propertyOwnerRole,
                propertyStatus
            ]
        );

        const property_id = propertyResult.insertId;

        // 1b. If agent added property, create request record for builder
        let request_id = null;
        if (uploaded_by_role === 'agent') {
            if (agentIdForRequest && builderIdForRequest) {
                const initialStatus = propertyStatus === 'active' ? 'approved' : 'pending';
                const [requestResult] = await connection.query(
                    `INSERT INTO property_requests (property_id, agent_id, builder_id, status)
                     VALUES (?, ?, ?, ?)`,
                    [property_id, agentIdForRequest, builderIdForRequest, initialStatus]
                );
                request_id = requestResult.insertId;

                // Notify the builder about the pending submission
                if (initialStatus === 'pending' && builderIdForRequest) {
                    const [agentRows] = await connection.query(
                        'SELECT name FROM users WHERE id = ?',
                        [agentIdForRequest]
                    );
                    const agentName = agentRows?.[0]?.name || 'An agent';
                    await connection.query(
                        `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id)
                         VALUES (?, 'property_submission', 'New property submission', ?, 'property_request', ?)`,
                        [builderIdForRequest, `${agentName} submitted "${title}" for your approval.`, request_id]
                    );
                }
                // Notify the builder about the auto-approved submission (Direct for My Builder)
                if (initialStatus === 'approved' && builderIdForRequest) {
                    const [activeAssignRows] = await connection.query(
                        "SELECT id FROM property_agent_assignments WHERE property_id = ? AND status = 'active' FOR UPDATE",
                        [property_id]
                    );
                    if (activeAssignRows.length === 0) {
                        await connection.query(
                            `INSERT INTO property_agent_assignments
                             (property_id, agent_id, builder_id, assignment_origin, source_property_request_id, status, assigned_by)
                             VALUES (?, ?, ?, 'agent_submission_approved', ?, 'active', ?)`,
                            [property_id, agentIdForRequest, builderIdForRequest, request_id, builderIdForRequest]
                        );
                    }
                    await connection.query(
                        `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id)
                         VALUES (?, 'property_upload', 'Property uploaded by agent', 'Your agent has uploaded a new property on your behalf.', 'property_request', ?)`,
                        [builderIdForRequest, request_id]
                    );
                }
            }
        }

        // 2. Insert property images and move files to structured storage
        if (images && images.length > 0) {
            // Fetch builder email for folder structure
            const [ownerRows] = await connection.query(
                "SELECT email FROM users WHERE id = ?",
                [propertyOwnerId]
            );
            const ownerEmail = ownerRows[0]?.email || 'unknown';

            // Format safe folder names
            const safeEmail = ownerEmail.replace(/[^a-zA-Z0-9_\-\.]/g, '_');
            const safeTitle = title.replace(/[^a-zA-Z0-9_\-\.]/g, '_');

            const builderFolderName = `${propertyOwnerId}_${safeEmail}`;
            const propertyFolderName = `${property_id}_${safeTitle}`;

            const uploadsDir = path.join(__dirname, '..', '..', '..', 'uploads');
            const imagesRsDir = path.join(__dirname, '..', '..', 'images_rs', builderFolderName, propertyFolderName);

            // Create target directory
            try {
                fs.mkdirSync(imagesRsDir, { recursive: true });
            } catch (err) {
                console.warn('Could not create images_rs directory:', imagesRsDir, err.message);
            }

            for (let i = 0; i < images.length; i++) {
                const image = images[i];
                let finalUrl = image.image_url || image.url;

                console.log(`[images_rs] Processing image ${i}: finalUrl = ${finalUrl}`);

                // If the URL points to our temp uploads directory, move it
                if (finalUrl && finalUrl.includes('/uploads/')) {
                    const filename = finalUrl.split('/').pop();
                    const sourcePath = path.join(uploadsDir, filename);
                    const destPath = path.join(imagesRsDir, filename);

                    console.log(`[images_rs] filename=${filename}`);
                    console.log(`[images_rs] sourcePath=${sourcePath}`);
                    console.log(`[images_rs] destPath=${destPath}`);
                    console.log(`[images_rs] source exists? ${fs.existsSync(sourcePath)}`);

                    try {
                        if (fs.existsSync(sourcePath)) {
                            // Copy then unlink to ensure we don't lose the file if something crashes mid-move
                            fs.copyFileSync(sourcePath, destPath);
                            fs.unlinkSync(sourcePath);

                            // Update the URL to point to the new structured path
                            finalUrl = finalUrl.replace('/uploads/', `/images_rs/${builderFolderName}/${propertyFolderName}/`);
                            console.log(`[images_rs] ✅ Moved successfully. New URL: ${finalUrl}`);
                        } else {
                            console.error(`[images_rs] ❌ Source file NOT found: ${sourcePath}`);
                            // List what IS in uploadsDir for debugging
                            try {
                                const filesInUploads = fs.readdirSync(uploadsDir).filter(f => f.startsWith('property-')).slice(0, 5);
                                console.log(`[images_rs] Sample files in uploads/: ${filesInUploads.join(', ')}`);
                            } catch (e) { }
                        }
                    } catch (err) {
                        console.error(`[images_rs] Failed to move image ${filename}:`, err.message);
                    }
                } else {
                    console.log(`[images_rs] URL does not contain /uploads/, skipping move`);
                }

                await connection.query(
                    `INSERT INTO property_images (property_id, image_url, is_primary, sort_order)
                     VALUES (?, ?, ?, ?)`,
                    [property_id, finalUrl, i === 0, i]
                );
            }
        }

        // 3. Insert validated property features (deduplicated by feature_name)
        if (featureCheck.present && featureCheck.features.length > 0) {
            for (const feature of featureCheck.features) {
                await connection.query(
                    `INSERT INTO property_features (property_id, feature_name, feature_value)
                     VALUES (?, ?, ?)
                     ON DUPLICATE KEY UPDATE feature_value = VALUES(feature_value)`,
                    [property_id, feature.name, feature.value]
                );
            }
        }

        // 3b. Insert selected UAE property view mappings (deduplicated)
        if (viewCheck.present && viewCheck.viewIds.length > 0) {
            const viewRows = viewCheck.viewIds.map((vid) => [property_id, vid]);
            await connection.query(
                `INSERT IGNORE INTO property_view_mappings (property_id, view_option_id) VALUES ?`,
                [viewRows]
            );
        }

        // 4. Insert property documents
        if (documents && Object.keys(documents).length > 0) {
            await connection.query(
                `INSERT INTO property_documents (property_id, government_approval, property_code, supporting_document_url)
         VALUES (?, ?, ?, ?)`,
                [
                    property_id,
                    documents.government_approval || null,
                    documents.property_code || null,
                    documents.supporting_document_url || null
                ]
            );
        }

        // Commit transaction
        await connection.commit();
        invalidateInventoryRecommendationCache();

        if (propertyStatus === 'active') {
            await triggerSimilarityRefreshAfterWrite(property_id);
        }

        res.status(201).json({
            success: true,
            message: uploaded_by_role === 'agent'
                ? (propertyStatus === 'active'
                    ? 'Property added successfully for your builder'
                    : 'Property saved and sent to builder for approval')
                : 'Property added successfully',
            property_id,
            request_id,
            data: {
                id: property_id,
                title: String(title).trim(),
                price: parsedPrice,
                currency_code: effectiveCurrency,
                rental_period: specs.rental_period,
                emirate: specs.emirate,
                community: specs.community,
                building_name: specs.building_name,
                city: effectiveCity,
                state: effectiveState,
                view_ids: viewCheck.viewIds,
                status: propertyStatus,
                is_verified: false
            }
        });

    } catch (error) {
        await connection.rollback();
        console.error('Add property error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to add property',
            error: error.message
        });
    } finally {
        connection.release();
    }
};

// Get properties uploaded by logged-in agent/builder
exports.getMyProperties = async (req, res) => {
    try {
        const userId = req.user?.id;
        const userRole = req.user?.role;

        if (!userId || !userRole) {
            return res.status(401).json({
                success: false,
                message: 'User authentication required'
            });
        }

        // Fetch properties uploaded by this user with all images
        // For agents: also include properties they submitted via property_requests that are approved (active)
        // For builders: only properties they uploaded directly
        let query;
        let params;

        if (userRole === 'agent') {
            query = `SELECT 
                p.*,
                pt.name AS property_type_name,
                pt.category AS property_category,
                ${VIEWS_SUBQUERY},
                pi.image_url,
                pi.is_primary
            FROM properties p
            LEFT JOIN property_types pt ON p.property_type_id = pt.id
            LEFT JOIN property_images pi ON p.id = pi.property_id
            LEFT JOIN property_requests pr ON p.id = pr.property_id AND pr.agent_id = ?
            WHERE (
                (p.uploaded_by = ? AND p.uploaded_by_role = ?)
                OR 
                (pr.agent_id = ? AND pr.status = 'approved' AND p.status IN ('active', 'sold', 'rented'))
            )
            ORDER BY p.created_at DESC, pi.sort_order ASC`;
            params = [userId, userId, userRole, userId];
        } else {
            // Builder: only properties they uploaded directly
            query = `SELECT 
                p.*,
                pt.name AS property_type_name,
                pt.category AS property_category,
                ${VIEWS_SUBQUERY},
                pi.image_url,
                pi.is_primary
            FROM properties p
            LEFT JOIN property_types pt ON p.property_type_id = pt.id
            LEFT JOIN property_images pi ON p.id = pi.property_id
            WHERE p.uploaded_by = ? AND p.uploaded_by_role = ?
            ORDER BY p.created_at DESC, pi.sort_order ASC`;
            params = [userId, userRole];
        }

        const [rows] = await pool.query(query, params);

        // Group images by property
        const propertiesMap = new Map();

        rows.forEach(row => {
            if (!propertiesMap.has(row.id)) {
                propertiesMap.set(row.id, {
                    id: row.id,
                    uploaded_by: row.uploaded_by,
                    title: row.title,
                    description: row.description,
                    price: row.price,
                    listing_type: row.listing_type,
                    listingType: row.listing_type,
                    address: row.address,
                    city: row.city,
                    state: row.state,
                    pincode: row.pincode,
                    latitude: row.latitude ?? null,
                    longitude: row.longitude ?? null,
                    ...formatPropertyTypeAndSpecs(row),
                    status: row.status,
                    isVerified: row.is_verified,
                    createdAt: row.created_at,
                    updatedAt: row.updated_at,
                    images: []
                });
            }

            if (row.image_url) {
                const property = propertiesMap.get(row.id);
                property.images.push({
                    url: row.image_url,
                    image_url: row.image_url,
                    isPrimary: row.is_primary === 1
                });
            }
        });



        // Transform to array and set primary image
        const transformedProperties = Array.from(propertiesMap.values()).map(prop => ({
            ...prop,
            primaryImage: prop.images.find(img => img.isPrimary)?.url ||
                prop.images[0]?.url ||
                'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800',
            imageCount: prop.images.length
        }));

        res.json({
            success: true,
            properties: transformedProperties,
            total: transformedProperties.length
        });

    } catch (error) {
        console.error('Get my properties error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch properties',
            error: error.message
        });
    }
};

// get all properties
exports.getAllProperties = async (req, res) => {
    try {
        const {
            limit = 50,
            offset = 0,
            purpose,
            listing_type,
            rental_period,
            property_type,
            property_type_id,
            category,
            minPrice,
            maxPrice,
            currency_code,
            currency,
            emirate,
            community,
            city,
            state,
            is_studio,
            bedrooms,
            minBedrooms,
            bathrooms,
            maids_room,
            furnishing_status,
            possession_status,
            completion_status,
            ownership_type,
            commercial_subtype,
            minArea,
            maxArea,
            minBua,
            maxBua,
            minPlotArea,
            maxPlotArea,
            parking_spaces,
            view_ids,
            views,
            sort,
            sortBy,
        } = req.query;

        const effectiveAreaExpr = `(CASE
            WHEN LOWER(pt.name) = 'plot' THEN COALESCE(p.plot_area_sqft, CASE WHEN p.currency_code = 'INR' THEN p.area_sqft END)
            WHEN p.currency_code = 'INR' THEN COALESCE(p.area_sqft, p.built_up_area_sqft)
            ELSE p.built_up_area_sqft
        END)`;
        const effectiveBuaExpr = `(CASE
            WHEN p.currency_code = 'INR' AND p.built_up_area_sqft IS NULL THEN p.area_sqft
            ELSE p.built_up_area_sqft
        END)`;
        const effectivePlotExpr = `(CASE
            WHEN p.currency_code = 'INR' AND p.plot_area_sqft IS NULL THEN p.area_sqft
            ELSE p.plot_area_sqft
        END)`;

        let query = `
            SELECT 
                p.*,
                pt.name as property_type_name,
                pt.category as property_category,
                pr.agent_id as request_agent_id,
                u.id as lister_id,
                u.name as lister_name,
                u.email as lister_email,
                u.phone as lister_phone,
                u.profile_image as lister_image,
                u.role as lister_role,
                u.is_verified as lister_is_verified,
                lb.company_name as builder_company_name,
                lb.verification_status as builder_verification_status,
                la.agency_name as agent_agency_name,
                la.professional_title as agent_professional_title,
                COALESCE(la.city, lb.city) as lister_city,
                COALESCE(la.experience_years, lb.experience_years) as lister_experience_years,
                (SELECT COUNT(*) FROM favorites f WHERE f.property_id = p.id) as favorite_count,
                (SELECT COUNT(*) FROM property_views v WHERE v.property_id = p.id) as view_count,
                EXISTS(
                    SELECT 1 FROM favorites f2
                    WHERE f2.property_id = p.id AND f2.user_id = ?
                ) as is_favorited,
                (
                    SELECT JSON_ARRAYAGG(pi2.image_url)
                    FROM property_images pi2
                    WHERE pi2.property_id = p.id
                    ORDER BY pi2.is_primary DESC, pi2.sort_order ASC
                ) as images_json,
                (
                    SELECT pi3.image_url
                    FROM property_images pi3
                    WHERE pi3.property_id = p.id
                    ORDER BY pi3.is_primary DESC, pi3.sort_order ASC
                    LIMIT 1
                ) as primary_image_url,
                (
                    SELECT JSON_ARRAYAGG(JSON_OBJECT('name', pf.feature_name, 'value', pf.feature_value))
                    FROM property_features pf
                    WHERE pf.property_id = p.id
                ) as features_json,
                ${VIEWS_SUBQUERY}
            FROM properties p
            LEFT JOIN property_types pt ON p.property_type_id = pt.id
            LEFT JOIN property_requests pr ON pr.property_id = p.id
            LEFT JOIN users u ON u.id = COALESCE(pr.agent_id, p.uploaded_by)
            LEFT JOIN builders lb ON lb.user_id = u.id
            LEFT JOIN agents la ON la.user_id = u.id
            WHERE p.status IN ('active', 'sold', 'rented')
        `;

        const params = [req.user?.id || 0];

        const effectiveListingType = listing_type || purpose;
        if (effectiveListingType !== undefined && effectiveListingType !== '') {
            const normLT = String(effectiveListingType).trim().toLowerCase();
            if (!VALID_LISTING_TYPES.includes(normLT)) {
                return res.status(400).json({ success: false, message: "Invalid listing_type filter. Allowed values: 'sale', 'rent'" });
            }
            query += ` AND p.listing_type = ?`;
            params.push(normLT);
        }

        if (rental_period !== undefined && rental_period !== '') {
            const normRP = String(rental_period).trim().toLowerCase();
            if (!VALID_RENTAL_PERIODS.includes(normRP)) {
                return res.status(400).json({ success: false, message: "Invalid rental_period filter. Allowed values: 'monthly', 'yearly'" });
            }
            query += ` AND p.rental_period = ?`;
            params.push(normRP);
        }

        const rawCurrencyFilter = currency_code !== undefined ? currency_code : currency;
        if (rawCurrencyFilter !== undefined && rawCurrencyFilter !== '') {
            const normCur = normalizeCurrency(rawCurrencyFilter);
            if (normCur.error) {
                return res.status(400).json({ success: false, message: normCur.error });
            }
            query += ` AND p.currency_code = ?`;
            params.push(normCur.value);
        }

        if (emirate !== undefined && emirate !== '') {
            const rawEmirates = String(emirate)
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
            const normalizedEmirates = [];
            for (const rawE of rawEmirates) {
                const emRes = normalizeEmirate(rawE);
                if (emRes.error) {
                    return res.status(400).json({ success: false, message: emRes.error });
                }
                if (emRes.value) normalizedEmirates.push(emRes.value);
            }
            if (normalizedEmirates.length === 1) {
                query += ` AND p.emirate = ?`;
                params.push(normalizedEmirates[0]);
            } else if (normalizedEmirates.length > 1) {
                query += ` AND p.emirate IN (${normalizedEmirates.map(() => '?').join(', ')})`;
                params.push(...normalizedEmirates);
            }
        }

        if (community !== undefined && community !== '') {
            query += ` AND LOWER(p.community) LIKE LOWER(?)`;
            params.push(`%${String(community).trim()}%`);
        }

        if (property_type_id !== undefined && property_type_id !== '') {
            query += ` AND p.property_type_id = ?`;
            params.push(Number(property_type_id));
        } else if (property_type !== undefined && property_type !== '') {
            const trimmedType = String(property_type).trim();
            if (/^\d+$/.test(trimmedType)) {
                query += ` AND p.property_type_id = ?`;
                params.push(Number(trimmedType));
            } else {
                query += ` AND (LOWER(pt.name) = LOWER(?) OR LOWER(pt.category) = LOWER(?))`;
                params.push(trimmedType, trimmedType);
            }
        }

        if (category) {
            query += ` AND LOWER(pt.category) = LOWER(?)`;
            params.push(String(category).trim());
        }

        if (minPrice !== undefined && minPrice !== '') {
            query += ` AND p.price >= ?`;
            params.push(Number(minPrice));
        }

        if (maxPrice !== undefined && maxPrice !== '') {
            query += ` AND p.price <= ?`;
            params.push(Number(maxPrice));
        }

        if (city) {
            query += ` AND (p.city = ? OR LOWER(p.emirate) = LOWER(?))`;
            params.push(city, city);
        }

        if (state) {
            query += ` AND p.state = ?`;
            params.push(state);
        }

        if (is_studio !== undefined && is_studio !== '') {
            const studioCheck = parseOptionalBoolean(is_studio, 'is_studio');
            if (studioCheck.error) {
                return res.status(400).json({ success: false, message: studioCheck.error });
            }
            if (studioCheck.value !== null) {
                query += ` AND p.is_studio = ?`;
                params.push(studioCheck.value);
            }
        }

        if (bedrooms !== undefined && bedrooms !== '') {
            const bNum = Number(bedrooms);
            if (!Number.isInteger(bNum) || bNum < 0) {
                return res.status(400).json({ success: false, message: 'Invalid bedrooms filter' });
            }
            query += ` AND p.bedrooms = ?`;
            params.push(bNum);
        }

        if (minBedrooms !== undefined && minBedrooms !== '') {
            const mbNum = Number(minBedrooms);
            if (!Number.isInteger(mbNum) || mbNum < 0) {
                return res.status(400).json({ success: false, message: 'Invalid minBedrooms filter' });
            }
            query += ` AND p.bedrooms >= ?`;
            params.push(mbNum);
        }

        if (bathrooms !== undefined && bathrooms !== '') {
            query += ` AND p.bathrooms >= ?`;
            params.push(Number(bathrooms));
        }

        if (maids_room !== undefined && maids_room !== '') {
            const maidsCheck = parseOptionalBoolean(maids_room, 'maids_room');
            if (maidsCheck.error) {
                return res.status(400).json({ success: false, message: maidsCheck.error });
            }
            if (maidsCheck.value !== null) {
                query += ` AND p.maids_room = ?`;
                params.push(maidsCheck.value);
            }
        }

        if (furnishing_status) {
            query += ` AND p.furnishing_status = ?`;
            params.push(String(furnishing_status).trim().toLowerCase());
        }

        if (possession_status) {
            query += ` AND p.possession_status = ?`;
            params.push(String(possession_status).trim().toLowerCase());
        }

        if (completion_status !== undefined && completion_status !== '') {
            const normCS = String(completion_status).trim().toLowerCase();
            if (!VALID_COMPLETION_STATUSES.includes(normCS)) {
                return res.status(400).json({ success: false, message: `Invalid completion_status filter. Allowed: ${VALID_COMPLETION_STATUSES.join(', ')}` });
            }
            query += ` AND p.completion_status = ?`;
            params.push(normCS);
        }

        if (ownership_type !== undefined && ownership_type !== '') {
            const normOT = String(ownership_type).trim().toLowerCase();
            if (!VALID_OWNERSHIP_TYPES.includes(normOT)) {
                return res.status(400).json({ success: false, message: `Invalid ownership_type filter. Allowed: ${VALID_OWNERSHIP_TYPES.join(', ')}` });
            }
            query += ` AND p.ownership_type = ?`;
            params.push(normOT);
        }

        if (commercial_subtype !== undefined && commercial_subtype !== '') {
            const normSub = String(commercial_subtype).trim().toLowerCase();
            if (!VALID_COMMERCIAL_SUBTYPES.includes(normSub)) {
                return res.status(400).json({ success: false, message: `Invalid commercial_subtype filter. Allowed: ${VALID_COMMERCIAL_SUBTYPES.join(', ')}` });
            }
            query += ` AND LOWER(p.commercial_subtype) = ?`;
            params.push(normSub);
        }

        if (minBua !== undefined && minBua !== '') {
            query += ` AND ${effectiveBuaExpr} >= ?`;
            params.push(Number(minBua));
        }

        if (maxBua !== undefined && maxBua !== '') {
            query += ` AND ${effectiveBuaExpr} <= ?`;
            params.push(Number(maxBua));
        }

        if (minPlotArea !== undefined && minPlotArea !== '') {
            query += ` AND ${effectivePlotExpr} >= ?`;
            params.push(Number(minPlotArea));
        }

        if (maxPlotArea !== undefined && maxPlotArea !== '') {
            query += ` AND ${effectivePlotExpr} <= ?`;
            params.push(Number(maxPlotArea));
        }

        if (minArea !== undefined && minArea !== '') {
            query += ` AND ${effectiveAreaExpr} >= ?`;
            params.push(Number(minArea));
        }

        if (maxArea !== undefined && maxArea !== '') {
            query += ` AND ${effectiveAreaExpr} <= ?`;
            params.push(Number(maxArea));
        }

        if (parking_spaces !== undefined && parking_spaces !== '') {
            query += ` AND p.parking_spaces >= ?`;
            params.push(Number(parking_spaces));
        }

        const rawViewsFilter = view_ids !== undefined ? view_ids : views;
        if (rawViewsFilter !== undefined && rawViewsFilter !== '') {
            const viewTokens = (Array.isArray(rawViewsFilter) ? rawViewsFilter : String(rawViewsFilter).split(','))
                .map((v) => String(v).trim())
                .filter(Boolean);
            const numericIds = viewTokens.filter((t) => /^\d+$/.test(t)).map(Number);
            const slugs = viewTokens.filter((t) => !/^\d+$/.test(t)).map((s) => s.toLowerCase());
            const viewConds = [];
            if (numericIds.length > 0) {
                viewConds.push(`pvo.id IN (${numericIds.map(() => '?').join(', ')})`);
                params.push(...numericIds);
            }
            if (slugs.length > 0) {
                viewConds.push(`LOWER(pvo.slug) IN (${slugs.map(() => '?').join(', ')})`);
                params.push(...slugs);
            }
            if (viewConds.length > 0) {
                query += ` AND EXISTS (
                    SELECT 1 FROM property_view_mappings pvm
                    JOIN property_view_options pvo ON pvo.id = pvm.view_option_id AND pvo.is_active = 1
                    WHERE pvm.property_id = p.id AND (${viewConds.join(' OR ')})
                )`;
            }
        }

        const rawSort = String(sort || sortBy || 'newest').trim().toLowerCase();
        const SORT_SQL = {
            newest: 'p.created_at DESC, p.id DESC',
            oldest: 'p.created_at ASC, p.id ASC',
            price_asc: 'p.price ASC, p.created_at DESC',
            price_desc: 'p.price DESC, p.created_at DESC',
            area_asc: `${effectiveAreaExpr} IS NULL, ${effectiveAreaExpr} ASC, p.created_at DESC`,
            area_desc: `${effectiveAreaExpr} DESC, p.created_at DESC`,
            bua_asc: `${effectiveBuaExpr} IS NULL, ${effectiveBuaExpr} ASC, p.created_at DESC`,
            bua_desc: `${effectiveBuaExpr} DESC, p.created_at DESC`,
        };
        if (!SORT_SQL[rawSort]) {
            return res.status(400).json({
                success: false,
                message: `Invalid sort option '${rawSort}'. Allowed: ${Object.keys(SORT_SQL).join(', ')}`,
            });
        }

        query += ` 
            ORDER BY ${SORT_SQL[rawSort]}
            LIMIT ? OFFSET ?
        `;
        params.push(parseInt(limit, 10) || 50, parseInt(offset, 10) || 0);

        const [properties] = await pool.query(query, params);

        const transformedProperties = properties.map(prop => {
            // Parse images JSON array from subquery
            let imagesArray = [];
            try {
                const raw = prop.images_json;
                if (raw) {
                    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
                    if (Array.isArray(parsed)) {
                        imagesArray = parsed.filter(u => u !== null);
                    }
                }
            } catch (e) { /* ignore parse errors */ }

            // Parse features JSON array from subquery
            let featuresArray = [];
            try {
                const raw = prop.features_json;
                if (raw) {
                    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
                    if (Array.isArray(parsed)) {
                        featuresArray = parsed.filter(f => f && f.name !== null);
                    }
                }
            } catch (e) { /* ignore parse errors */ }

            const primaryImage = prop.primary_image_url || imagesArray[0] || null;

            return {
                id: prop.id,
                title: prop.title,
                price: prop.price,
                purpose: prop.listing_type,
                listing_type: prop.listing_type,
                listingType: prop.listing_type,
                address: prop.address,
                city: prop.city,
                state: prop.state,
                pincode: prop.pincode,
                latitude: prop.latitude ?? null,
                longitude: prop.longitude ?? null,
                ...formatPropertyTypeAndSpecs(prop),
                area: prop.area_sqft != null ? `${prop.area_sqft} sq ft` : null,
                description: prop.description,
                status: prop.status,
                isVerified: Boolean(prop.is_verified),
                isFavorited: Boolean(prop.is_favorited),
                viewCount: prop.view_count,
                favoriteCount: prop.favorite_count,
                // Single image for list cards
                image: primaryImage,
                imageUrl: primaryImage,
                // Full images array for detail screen
                images: imagesArray,
                // Features / amenities for detail screen
                features: featuresArray,
                uploaded_by: prop.uploaded_by,
                uploaded_by_role: prop.uploaded_by_role,
                owner: buildOwnerPayload(prop),
            };
        });

        res.json({
            success: true,
            properties: transformedProperties,
            total: transformedProperties.length,
        });

    } catch (err) {
        console.error("Error fetching properties:", err);
        res.status(500).json({
            success: false,
            message: "Failed to fetch properties",
            error: err.message
        });
    }
};

// get single property
exports.getPropertyById = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user?.id;
        const userRole = req.user?.role;
        const [properties] = await pool.query(
            `SELECT 
        p.*,
        pt.name as property_type_name,
        pt.category as property_category,
        pr.agent_id as request_agent_id,
        u.id as lister_id,
        u.name as lister_name,
        u.email as lister_email,
        u.phone as lister_phone,
        u.profile_image as lister_image,
        u.role as lister_role,
        u.is_verified as lister_is_verified,
        lb.company_name as builder_company_name,
        lb.verification_status as builder_verification_status,
        la.agency_name as agent_agency_name,
        la.professional_title as agent_professional_title,
        COALESCE(la.city, lb.city) as lister_city,
        COALESCE(la.experience_years, lb.experience_years) as lister_experience_years,

        EXISTS(
            SELECT 1 FROM favorites 
            WHERE property_id = p.id AND user_id = ?
        ) as is_favorited,

        (
            SELECT JSON_ARRAYAGG(image_url)
            FROM property_images
            WHERE property_id = p.id
            ORDER BY is_primary DESC, sort_order ASC
        ) as images,

        (
            SELECT JSON_ARRAYAGG(
                JSON_OBJECT('name', feature_name, 'value', feature_value)
            )
            FROM property_features
            WHERE property_id = p.id
        ) as features,

        ${VIEWS_SUBQUERY}

    FROM properties p
    LEFT JOIN property_types pt ON p.property_type_id = pt.id
    LEFT JOIN property_requests pr ON pr.property_id = p.id
    LEFT JOIN users u ON u.id = COALESCE(pr.agent_id, p.uploaded_by)
    LEFT JOIN builders lb ON lb.user_id = u.id
    LEFT JOIN agents la ON la.user_id = u.id
    WHERE p.id = ?`,
            [req.user?.id || 0, id]
        );

        if (properties.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Property not found"
            });
        }

        const property = properties[0];




        let can_edit = false;

        // Admin can edit
        if (userRole === 'admin') {
            can_edit = true;
        }

        // Direct uploader can edit
        if (!can_edit && userId && String(property.uploaded_by) === String(userId)) {
            can_edit = true;
        }

        // Agent who submitted request can edit
        if (!can_edit && userRole === 'agent' && userId) {
            const [reqRows] = await pool.query(
                `SELECT id FROM property_requests 
         WHERE property_id = ? AND agent_id = ?`,
                [property.id, userId]
            );

            if (reqRows.length > 0) {
                can_edit = true;
            }
        }

        // Parse images and features (handle JSON string or array and filter nulls)
        const rawImages = typeof property.images === 'string' ? JSON.parse(property.images) : property.images;
        const rawFeatures = typeof property.features === 'string' ? JSON.parse(property.features) : property.features;
        const parsedImages = Array.isArray(rawImages) ? rawImages.filter(img => img !== null) : [];
        const parsedFeatures = Array.isArray(rawFeatures) ? rawFeatures.filter(f => f && f.name !== null) : [];

        res.json({
            success: true,
            property: {
                id: property.id,
                title: property.title,
                price: property.price,
                purpose: property.listing_type,
                listing_type: property.listing_type,
                listingType: property.listing_type,
                address: property.address,
                city: property.city,
                state: property.state,
                pincode: property.pincode,
                latitude: property.latitude ?? null,
                longitude: property.longitude ?? null,
                ...formatPropertyTypeAndSpecs(property),
                area: property.area_sqft != null ? `${property.area_sqft} sq ft` : null,
                sqft: property.area_sqft,
                description: property.description,
                status: property.status,
                isVerified: Boolean(property.is_verified),
                isFavorited: Boolean(property.is_favorited),
                createdAt: property.created_at,
                updatedAt: property.updated_at,
                images: parsedImages,
                image: parsedImages[0] || null,
                features: parsedFeatures,
                can_edit: can_edit,
                uploaded_by: property.uploaded_by,
                uploaded_by_role: property.uploaded_by_role,
                owner: buildOwnerPayload(property),
            },
        });

    } catch (err) {
        console.error("Error fetching property:", err);
        res.status(500).json({
            success: false,
            message: "Failed to fetch property",
            error: err.message
        });
    }
};

// search properties
exports.searchProperties = async (req, res) => {
    try {
        const { q } = req.query;

        if (!q || q.trim().length === 0) {
            return res.status(400).json({
                success: false,
                message: "Search query is required"
            });
        }

        const searchTerm = `%${q}%`;

        const [properties] = await pool.query(
            `SELECT 
                p.*,
                pt.name as property_type_name,
                pt.category as property_category,
                ${VIEWS_SUBQUERY},
                EXISTS(
                    SELECT 1 FROM favorites 
                    WHERE property_id = p.id AND user_id = ?
                ) as is_favorited
            FROM properties p
            LEFT JOIN property_types pt ON p.property_type_id = pt.id
            WHERE p.status IN ('active', 'sold', 'rented')
            AND (
                p.title LIKE ? OR
                p.description LIKE ? OR
                p.community LIKE ? OR
                p.building_name LIKE ? OR
                p.emirate LIKE ? OR
                p.city LIKE ? OR
                p.state LIKE ? OR
                p.address LIKE ?
            )
            ORDER BY p.created_at DESC
            LIMIT 50`,
            [req.user?.id || 0, searchTerm, searchTerm, searchTerm, searchTerm, searchTerm, searchTerm, searchTerm, searchTerm]
        );

        const transformedProperties = properties.map(prop => ({
            id: prop.id,
            title: prop.title,
            price: prop.price,
            purpose: prop.listing_type,
            listing_type: prop.listing_type,
            listingType: prop.listing_type,
            address: prop.address,
            city: prop.city,
            state: prop.state,
            ...formatPropertyTypeAndSpecs(prop),
            area: prop.area_sqft != null ? `${prop.area_sqft} sq ft` : null,
            isFavorited: Boolean(prop.is_favorited),
            uploaded_by: prop.uploaded_by,
        }));

        res.json({
            success: true,
            properties: transformedProperties,
            total: transformedProperties.length,
        });

    } catch (err) {
        console.error("Error searching properties:", err);
        res.status(500).json({
            success: false,
            message: "Search failed",
            error: err.message
        });
    }
};

exports.addPropertyView = async (req, res) => {
    try {
        const propertyId = req.params.id;
        const userId = req.user?.id || null;

        await pool.query(
            "INSERT INTO property_views (user_id, property_id) VALUES (?, ?)",
            [userId, propertyId]
        );

        if (userId) {
            await markUserInterestProfileStale(userId);
            invalidateUserRecommendationCache(userId);
        }

        res.json({ success: true });

    } catch (error) {
        console.error("View error:", error);
        res.status(500).json({ success: false });
    }
};

// GET /properties/cities?search=TEXT
// Returns distinct city names from properties where cities match the search text
exports.getCities = async (req, res) => {
    try {
        const { search = '' } = req.query;

        if (!search || search.trim().length === 0) {
            return res.json({ success: true, cities: [] });
        }

        const searchTerm = `%${search.trim()}%`;

        const [rows] = await pool.query(
            `SELECT DISTINCT city 
             FROM properties 
             WHERE city IS NOT NULL 
               AND city != '' 
               AND city LIKE ? 
               AND status IN ('active', 'sold', 'rented')
             ORDER BY city ASC
             LIMIT 10`,
            [searchTerm]
        );

        const cities = rows.map(r => r.city);

        res.json({ success: true, cities });

    } catch (err) {
        console.error("getCities error:", err);
        res.status(500).json({ success: false, message: "Failed to fetch cities", error: err.message });
    }
};

// GET /properties/search?city=CITY_NAME
// Returns all active properties in a given city with images
exports.searchByCity = async (req, res) => {
    try {
        const { city } = req.query;

        if (!city || city.trim().length === 0) {
            return res.status(400).json({ success: false, message: 'city parameter is required' });
        }

        const [properties] = await pool.query(
            `SELECT 
                p.*,
                pt.name as property_type_name,
                pt.category as property_category,
                ${VIEWS_SUBQUERY},
                (
                    SELECT pi.image_url 
                    FROM property_images pi 
                    WHERE pi.property_id = p.id 
                    ORDER BY pi.is_primary DESC, pi.sort_order ASC 
                    LIMIT 1
                ) as primary_image,
                (
                    SELECT JSON_ARRAYAGG(pi2.image_url)
                    FROM property_images pi2
                    WHERE pi2.property_id = p.id
                    ORDER BY pi2.is_primary DESC, pi2.sort_order ASC
                ) as images_json,
                (
                    SELECT COUNT(*) FROM property_images pi3 WHERE pi3.property_id = p.id
                ) as image_count
             FROM properties p
             LEFT JOIN property_types pt ON p.property_type_id = pt.id
             WHERE (p.city = ? OR LOWER(p.emirate) = LOWER(?) OR LOWER(p.community) = LOWER(?))
               AND p.status IN ('active', 'sold', 'rented')
             ORDER BY p.created_at DESC
             LIMIT 50`,
            [city.trim(), city.trim(), city.trim()]
        );

        const transformed = properties.map(p => {
            let imagesArray = [];
            try {
                const raw = p.images_json;
                if (raw) {
                    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
                    if (Array.isArray(parsed)) {
                        imagesArray = parsed.filter(u => u !== null);
                    }
                }
            } catch (e) { /* ignore parse errors */ }

            return {
                id: p.id,
                title: p.title,
                description: p.description,
                price: p.price,
                purpose: p.listing_type,
                listing_type: p.listing_type,
                listingType: p.listing_type,
                address: p.address,
                city: p.city,
                state: p.state,
                pincode: p.pincode,
                ...formatPropertyTypeAndSpecs(p),
                area: p.area_sqft != null ? `${p.area_sqft} sq ft` : null,
                status: p.status,
                isVerified: Boolean(p.is_verified),
                image: p.primary_image || imagesArray[0] || 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800',
                imageUrl: p.primary_image || imagesArray[0] || 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800',
                images: imagesArray,
                imageCount: p.image_count || imagesArray.length || 0,
                uploaded_by: p.uploaded_by,
            };
        });

        res.json({
            success: true,
            properties: transformed,
            total: transformed.length,
            city: city.trim(),
        });

    } catch (err) {
        console.error("searchByCity error:", err);
        res.status(500).json({ success: false, message: "Search failed", error: err.message });
    }
};





// const pool = require("../config/db")

// // create property
// exports.createProperty = async (req,res) => {
//     try {
//         const {title, description, price, location }  = req.body

//         const ownerType = req.user.role  // buyer | builder | agent | admin 
//         const ownerId = req.user.id

//         const [result] = await pool.query(

//             `INSERT INTO properties
//             (title, description, price, location, owner_type, owner_id, is_verified)
//             VALUES (?,?,?,?,?,?, false)
//             `,
//             [title, description, price, location, ownerType, ownerId]

//         )

//         res.status(201).json({
//             message: "Property created. Pending verification",
//             property_id: result.insertId
//         })

//     } catch (err) {
//         res.status(500).json({error:err.message})

//     }

// }

// // temporary  for admin document verfication 
// exports.getVerifiedProperties = async (req, res) => {
//   try {
//     const [rows] = await pool.query(
//       `SELECT property_id, title, price, location
//        FROM properties
//        WHERE status = 'active'`
//     );

//     res.json(rows);
//   } catch (err) {
//     res.status(500).json({ error: err.message });
//   }
// };



// // get all properties
// exports.getAllProperties = async (req,res) => {
//   try {
//     const { limit = 50, offset = 0, type, minPrice, maxPrice } = req.query;

//     let query = `
//             SELECT 
//                 p.*,
//                 u.name as owner_name,
//                 u.email as owner_email,
//                 u.phone as owner_phone,
//                 COUNT(DISTINCT f.id) as favorite_count,
//                 COUNT(DISTINCT v.id) as view_count,
//                 EXISTS(
//                     SELECT 1 FROM favorites 
//                     WHERE property_id = p.id AND user_id = ?
//                 ) as is_favorited
//             FROM properties p
//             LEFT JOIN users u ON p.owner_id = u.id
//             LEFT JOIN favorites f ON p.id = f.property_id
//             LEFT JOIN property_views v ON p.id = v.property_id
//             WHERE p.is_active = TRUE
//         `;

//         if (type) {
//             query += ` AND p.listing_type = ?`;
//             params.push(type);
//         }

//         if (minPrice) {
//             query += ` AND p.price >= ?`;
//             params.push(minPrice);
//         }

//         if (maxPrice) {
//             query += ` AND p.price <= ?`;
//             params.push(maxPrice);
//         }

//         query += ` 
//             GROUP BY p.id
//             ORDER BY p.created_at DESC
//             LIMIT ? OFFSET ?
//         `;
//         params.push(parseInt(limit), parseInt(offset));

//         const [properties] = await pool.query(query, params);
//         const transformedProperties = properties.map(prop => ({
//             id: prop.id,
//             title: prop.title,
//             price: prop.price,
//             location: prop.location,
//             address: prop.address,
//             image: prop.main_image,
//             imageUrl: prop.main_image,
//             bedrooms: prop.bedrooms,
//             bathrooms: prop.bathrooms,
//             area: `${prop.area_sqft} sq ft`,
//             sqft: `${prop.area_sqft} sq ft`,
//             type: prop.listing_type,
//             listingType: prop.listing_type,
//             description: prop.description,
//             isFavorited: Boolean(prop.is_favorited),
//             viewCount: prop.view_count,
//             favoriteCount: prop.favorite_count,
//         }));

//         res.json({
//             success: true,
//             properties: transformedProperties,
//             total: transformedProperties.length,
//         });

//     } catch (err) {
//         console.error("Error fetching properties:", err);
//         res.status(500).json({ 
//             success: false,
//             message: "Failed to fetch properties",
//             error: err.message 
//         });
//     }
// };



// // get single property
// exports.getPropertyById = async (req, res) => {
//     try {
//         const { id } = req.params;

//         const [properties] = await pool.query(
//             `SELECT 
//                 p.*,
//                 u.name as owner_name,
//                 u.email as owner_email,
//                 u.phone as owner_phone,
//                 u.profile_image as owner_image,
//                 EXISTS(
//                     SELECT 1 FROM favorites 
//                     WHERE property_id = p.id AND user_id = ?
//                 ) as is_favorited
//             FROM properties p
//             LEFT JOIN users u ON p.owner_id = u.id
//             WHERE p.id = ? AND p.is_active = TRUE`,
//             [req.user.id, id]
//         );

//         if (properties.length === 0) {
//             return res.status(404).json({ 
//                 success: false,
//                 message: "Property not found" 
//             });
//         }

//         const property = properties[0];

//         res.json({
//             success: true,
//             property: {
//                 id: property.id,
//                 title: property.title,
//                 price: property.price,
//                 location: property.location,
//                 address: property.address,
//                 image: property.main_image,
//                 bedrooms: property.bedrooms,
//                 bathrooms: property.bathrooms,
//                 area: `${property.area_sqft} sq ft`,
//                 type: property.listing_type,
//                 description: property.description,
//                 isFavorited: Boolean(property.is_favorited),
//                 owner: {
//                     name: property.owner_name,
//                     email: property.owner_email,
//                     phone: property.owner_phone,
//                     image: property.owner_image,
//                 },
//             },
//         });

//     } catch (err) {
//         console.error("Error fetching property:", err);
//         res.status(500).json({ 
//             success: false,
//             message: "Failed to fetch property",
//             error: err.message 
//         });
//     }
// };


// // search properties
// exports.searchProperties = async (req, res) => {
//     try {
//         const { q } = req.query;

//         if (!q || q.trim().length === 0) {
//             return res.status(400).json({ 
//                 success: false,
//                 message: "Search query is required" 
//             });
//         }

//         const searchTerm = `%${q}%`;

//         const [properties] = await pool.query(
//             `SELECT 
//                 p.*,
//                 EXISTS(
//                     SELECT 1 FROM favorites 
//                     WHERE property_id = p.id AND user_id = ?
//                 ) as is_favorited
//             FROM properties p
//             WHERE p.is_active = TRUE
//             AND (
//                 p.title LIKE ? OR
//                 p.description LIKE ? OR
//                 p.location LIKE ? OR
//                 p.address LIKE ?
//             )
//             ORDER BY p.created_at DESC
//             LIMIT 50`,
//             [req.user.id, searchTerm, searchTerm, searchTerm, searchTerm]
//         );

//         const transformedProperties = properties.map(prop => ({
//             id: prop.id,
//             title: prop.title,
//             price: prop.price,
//             location: prop.location,
//             image: prop.main_image,
//             bedrooms: prop.bedrooms,
//             bathrooms: prop.bathrooms,
//             area: `${prop.area_sqft} sq ft`,
//             type: prop.listing_type,
//             isFavorited: Boolean(prop.is_favorited),
//         }));

//         res.json({
//             success: true,
//             properties: transformedProperties,
//             total: transformedProperties.length,
//         });

//     } catch (err) {
//         console.error("Error searching properties:", err);
//         res.status(500).json({ 
//             success: false,
//             message: "Search failed",
//             error: err.message 
//         });
//     }
// };


// // exports.getVerifiedProperties = async (req,res) => {
// //     try {
// //         const [rows] = await pool.query(
// //             `SELECT property_id, title, price, location
// //             FROM properties
// //             WHERE is_verified = true AND status = 'active'`
// //         )

// //         res.json(rows)

// //     } catch (err) {
// //         res.status(500).json({error:err.message})

// //     }

// // }


// //             WHERE is_verified = true AND status = 'active'`
// //         )

// //         res.json(rows)

// Update Property (builder or agent who owns it)
exports.updateProperty = async (req, res) => {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const propertyId = req.params.id;
        const userId = req.user?.id;
        const userRole = req.user?.role;

        // Fetch full existing property + type name for partial update & cross-field validation
        const [propRows] = await connection.query(
            `SELECT p.*, pt.name AS property_type_name
             FROM properties p
             LEFT JOIN property_types pt ON p.property_type_id = pt.id
             WHERE p.id = ?`,
            [propertyId]
        );
        if (!propRows || propRows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Property not found' });
        }
        const prop = propRows[0];

        // Allow: admin, the direct uploader, or an agent whose role is 'agent' on the property
        let authorized = userRole === 'admin'
            || String(prop.uploaded_by) === String(userId)
            || (userRole === 'agent' && prop.uploaded_by_role === 'agent');

        if (!authorized && userRole === 'agent') {
            // Also check if agent submitted via property_requests
            const [reqRows] = await connection.query(
                `SELECT id FROM property_requests WHERE property_id = ? AND agent_id = ? LIMIT 1`,
                [propertyId, userId]
            );
            if (reqRows && reqRows.length > 0) authorized = true;
        }

        if (!authorized) {
            await connection.rollback();
            return res.status(403).json({ success: false, message: 'Not authorized to edit this property' });
        }

        const {
            title,
            description,
            price,
            listing_type,
            property_type_id,
            address,
            city,
            state,
            pincode,
            latitude,
            longitude,
            features,
            images,
        } = req.body;

        let effectiveListingType = prop.listing_type;
        if (listing_type !== undefined) {
            const normalizedLT = String(listing_type).trim().toLowerCase();
            if (!VALID_LISTING_TYPES.includes(normalizedLT)) {
                await connection.rollback();
                return res.status(400).json({ success: false, message: "Invalid listing_type. Allowed values: 'sale', 'rent'" });
            }
            effectiveListingType = normalizedLT;
        }

        let effectiveTypeId = prop.property_type_id;
        let effectiveTypeName = prop.property_type_name || '';
        if (property_type_id !== undefined) {
            const parsedTypeId = Number(property_type_id);
            if (!Number.isInteger(parsedTypeId) || parsedTypeId <= 0) {
                await connection.rollback();
                return res.status(400).json({ success: false, message: 'Invalid property_type_id' });
            }
            await ensureDefaultPropertyTypes(connection);
            const [typeCheck] = await connection.query(
                'SELECT id, name FROM property_types WHERE id = ?',
                [parsedTypeId]
            );
            if (!typeCheck || typeCheck.length === 0) {
                await connection.rollback();
                return res.status(400).json({ success: false, message: 'Selected property type does not exist' });
            }
            effectiveTypeId = parsedTypeId;
            effectiveTypeName = typeCheck[0].name;
        }

        const parsedSpecs = parseAndValidatePropertyFields(req.body, {
            isUpdate: true,
            propertyTypeName: effectiveTypeName,
            listingType: effectiveListingType,
            existingRow: prop,
        });
        if (parsedSpecs.error) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: parsedSpecs.error });
        }

        const effectiveCommercialSubtype =
            parsedSpecs.effective?.commercial_subtype ?? prop.commercial_subtype;
        const featureCheck = validateFeaturesForProperty(
            features,
            effectiveTypeName,
            effectiveCommercialSubtype
        );
        if (featureCheck.error) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: featureCheck.error });
        }

        const viewCheck = await resolveAndValidateViewIds(connection, req.body);
        if (viewCheck.error) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: viewCheck.error });
        }

        const setClauses = [];
        const updateParams = [];

        if (title !== undefined) {
            setClauses.push('title = ?');
            updateParams.push(title);
        }
        if (description !== undefined) {
            setClauses.push('description = ?');
            updateParams.push(description);
        }
        if (price !== undefined) {
            const parsedPrice = toNumericPrice(price);
            if (parsedPrice === null || parsedPrice < 0) {
                await connection.rollback();
                return res.status(400).json({ success: false, message: 'Invalid price value' });
            }
            setClauses.push('price = ?');
            updateParams.push(parsedPrice);
        }
        if (listing_type !== undefined) {
            setClauses.push('listing_type = ?');
            updateParams.push(effectiveListingType);
        }
        if (property_type_id !== undefined) {
            setClauses.push('property_type_id = ?');
            updateParams.push(effectiveTypeId);
        }
        if (address !== undefined) {
            setClauses.push('address = ?');
            updateParams.push(address);
        }
        if (city !== undefined) {
            setClauses.push('city = ?');
            updateParams.push(city);
        } else if (parsedSpecs.presentFields.emirate) {
            setClauses.push('city = ?');
            updateParams.push(EMIRATE_LABELS[parsedSpecs.presentFields.emirate] || prop.city);
        }
        if (state !== undefined) {
            setClauses.push('state = ?');
            updateParams.push(state);
        }
        if (pincode !== undefined) {
            setClauses.push('pincode = ?');
            updateParams.push(pincode || null);
        }
        if (latitude !== undefined) {
            setClauses.push('latitude = ?');
            updateParams.push(latitude === '' ? null : latitude);
        }
        if (longitude !== undefined) {
            setClauses.push('longitude = ?');
            updateParams.push(longitude === '' ? null : longitude);
        }

        // Apply only spec/UAE fields explicitly present in req.body (supports partial updates AND explicit null clearing)
        for (const [col, val] of Object.entries(parsedSpecs.presentFields)) {
            setClauses.push(`${col} = ?`);
            updateParams.push(val);
        }

        if (setClauses.length > 0) {
            updateParams.push(propertyId);
            await connection.query(
                `UPDATE properties SET ${setClauses.join(', ')} WHERE id = ?`,
                updateParams
            );
        }

        // Replace validated features if explicitly provided as an array (deduplicated)
        if (featureCheck.present) {
            await connection.query(`DELETE FROM property_features WHERE property_id = ?`, [propertyId]);
            if (featureCheck.features.length > 0) {
                const featureRows = featureCheck.features.map(f => [propertyId, f.name, f.value]);
                await connection.query(
                    `INSERT INTO property_features (property_id, feature_name, feature_value) VALUES ?`,
                    [featureRows]
                );
            }
        }

        // Replace property view mappings if explicitly provided (omitted preserves existing views)
        if (viewCheck.present) {
            await connection.query(`DELETE FROM property_view_mappings WHERE property_id = ?`, [propertyId]);
            if (viewCheck.viewIds.length > 0) {
                const viewRows = viewCheck.viewIds.map(vid => [propertyId, vid]);
                await connection.query(
                    `INSERT IGNORE INTO property_view_mappings (property_id, view_option_id) VALUES ?`,
                    [viewRows]
                );
            }
        }

        // Replace images if provided (even empty array to clear)
        if (Array.isArray(images)) {
            // Fetch builder email for folder structure
            const [ownerRows] = await connection.query(
                "SELECT email FROM users WHERE id = ?",
                [prop.uploaded_by]
            );
            const ownerEmail = ownerRows[0]?.email || 'unknown';

            // Format safe folder names
            const safeEmail = ownerEmail.replace(/[^a-zA-Z0-9_\-\.]/g, '_');
            const currentTitle = title || prop.title || 'untitled';
            const safeTitle = currentTitle.replace(/[^a-zA-Z0-9_\-\.]/g, '_');

            const builderFolderName = `${prop.uploaded_by}_${safeEmail}`;
            const propertyFolderName = `${propertyId}_${safeTitle}`;

            const uploadsDir = path.join(__dirname, '..', '..', '..', 'uploads');
            const imagesRsDir = path.join(__dirname, '..', '..', 'images_rs', builderFolderName, propertyFolderName);

            // Create target directory
            try {
                fs.mkdirSync(imagesRsDir, { recursive: true });
            } catch (err) {
                console.warn('Could not create images_rs directory:', imagesRsDir, err.message);
            }

            await connection.query(`DELETE FROM property_images WHERE property_id = ?`, [propertyId]);

            if (images.length > 0) {
                const processedImages = [];
                for (let i = 0; i < images.length; i++) {
                    const image = images[i];
                    let finalUrl = image.image_url || image.url;

                    // If the URL points to our temp uploads directory, move it
                    if (finalUrl && finalUrl.includes('/uploads/')) {
                        const filename = finalUrl.split('/').pop();
                        const sourcePath = path.join(uploadsDir, filename);
                        const destPath = path.join(imagesRsDir, filename);

                        try {
                            if (fs.existsSync(sourcePath)) {
                                fs.copyFileSync(sourcePath, destPath);
                                fs.unlinkSync(sourcePath);
                                // Update the URL to point to the new structured path
                                finalUrl = `/images_rs/${builderFolderName}/${propertyFolderName}/${filename}`;
                            }
                        } catch (err) {
                            console.error(`[images_rs] Failed to move image ${filename}:`, err.message);
                        }
                    }
                    processedImages.push([propertyId, finalUrl, (image.is_primary || i === 0) ? 1 : 0, image.sort_order || i]);
                }

                if (processedImages.length > 0) {
                    await connection.query(
                        `INSERT INTO property_images (property_id, image_url, is_primary, sort_order) VALUES ?`,
                        [processedImages]
                    );
                }
            }
        }

        await connection.commit();
        invalidateInventoryRecommendationCache();

        const shouldRefreshSimilarity =
            featureCheck.present ||
            viewCheck.present ||
            setClauses.some((clause) =>
                PROPERTY_SIMILARITY_CONFIG.RELEVANT_UPDATE_FIELDS.has(clause.split('=')[0].trim())
            );
        if (shouldRefreshSimilarity) {
            await triggerSimilarityRefreshAfterWrite(propertyId);
        }

        // Return updated property (enriched like getPropertyById)
        const [properties] = await pool.query(
            `SELECT 
        p.*,
        pt.name as property_type_name,
        pt.category as property_category,
        pr.agent_id as request_agent_id,
        u.id as lister_id,
        u.name as lister_name,
        u.email as lister_email,
        u.phone as lister_phone,
        u.profile_image as lister_image,
        u.role as lister_role,
        u.is_verified as lister_is_verified,
        lb.company_name as builder_company_name,
        lb.verification_status as builder_verification_status,
        la.agency_name as agent_agency_name,
        la.professional_title as agent_professional_title,
        COALESCE(la.city, lb.city) as lister_city,
        COALESCE(la.experience_years, lb.experience_years) as lister_experience_years,
        EXISTS(
            SELECT 1 FROM favorites 
            WHERE property_id = p.id AND user_id = ?
        ) as is_favorited,
        (SELECT JSON_ARRAYAGG(image_url) FROM property_images WHERE property_id = p.id ORDER BY is_primary DESC, sort_order ASC) as images,
        (SELECT JSON_ARRAYAGG(JSON_OBJECT('name', feature_name, 'value', feature_value)) FROM property_features WHERE property_id = p.id) as features,
        ${VIEWS_SUBQUERY}
    FROM properties p
    LEFT JOIN property_types pt ON p.property_type_id = pt.id
    LEFT JOIN property_requests pr ON pr.property_id = p.id
    LEFT JOIN users u ON u.id = COALESCE(pr.agent_id, p.uploaded_by)
    LEFT JOIN builders lb ON lb.user_id = u.id
    LEFT JOIN agents la ON la.user_id = u.id
    WHERE p.id = ?`,
            [userId || 0, propertyId]
        );

        const property = properties[0];
        const parsedImages = property.images ? (typeof property.images === 'string' ? JSON.parse(property.images) : property.images).filter(img => img !== null) : [];
        const parsedFeatures = property.features ? (typeof property.features === 'string' ? JSON.parse(property.features) : property.features).filter(f => f && f.name !== null) : [];

        return res.json({
            success: true,
            message: 'Property updated successfully',
            property: {
                ...property,
                ...formatPropertyTypeAndSpecs(property),
                area: property.area_sqft != null ? `${property.area_sqft} sq ft` : null,
                images: parsedImages,
                features: parsedFeatures,
                isFavorited: Boolean(property.is_favorited),
                owner: buildOwnerPayload(property),
            }
        });

    } catch (err) {
        await connection.rollback();
        console.error('updateProperty error:', err);
        return res.status(500).json({ success: false, message: err.message });
    } finally {
        connection.release();
    }
};

// Toggle favorite property
exports.toggleFavorite = async (req, res) => {
    try {
        const userId = req.user.id;
        const propertyId = req.params.id;

        // Check if property exists
        const [propCheck] = await pool.query("SELECT id FROM properties WHERE id = ?", [propertyId]);
        if (propCheck.length === 0) {
            return res.status(404).json({ success: false, message: "Property not found" });
        }

        // Check if already favorited
        const [favCheck] = await pool.query(
            "SELECT id FROM favorites WHERE user_id = ? AND property_id = ?",
            [userId, propertyId]
        );

        if (favCheck.length > 0) {
            // Already favorited, so remove it
            await pool.query("DELETE FROM favorites WHERE user_id = ? AND property_id = ?", [userId, propertyId]);
            await markUserInterestProfileStale(userId);
            invalidateUserRecommendationCache(userId);
            return res.json({
                success: true,
                message: "Property removed from favorites",
                isFavorited: false
            });
        } else {
            // Not favorited, so add it
            await pool.query("INSERT INTO favorites (user_id, property_id) VALUES (?, ?)", [userId, propertyId]);
            await markUserInterestProfileStale(userId);
            invalidateUserRecommendationCache(userId);
            return res.json({
                success: true,
                message: "Property added to favorites",
                isFavorited: true
            });
        }
    } catch (err) {
        console.error("toggleFavorite error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// Get all favorited properties for a user
exports.getFavorites = async (req, res) => {
    try {
        const userId = req.user.id;

        const query = `
            SELECT 
                p.*,
                pt.name as property_type_name,
                pt.category as property_category,
                ${VIEWS_SUBQUERY},
                (
                    SELECT pi.image_url 
                    FROM property_images pi 
                    WHERE pi.property_id = p.id 
                    ORDER BY pi.is_primary DESC, pi.sort_order ASC 
                    LIMIT 1
                ) as primary_image_url
            FROM favorites f
            JOIN properties p ON f.property_id = p.id
            LEFT JOIN property_types pt ON p.property_type_id = pt.id
            WHERE f.user_id = ?
            ORDER BY f.created_at DESC
        `;

        const [rows] = await pool.query(query, [userId]);

        const favorites = rows.map(prop => ({
            id: prop.id,
            title: prop.title,
            price: prop.price,
            purpose: prop.listing_type,
            listing_type: prop.listing_type,
            listingType: prop.listing_type,
            location: `${prop.city}, ${prop.state}`,
            city: prop.city,
            state: prop.state,
            address: prop.address,
            image: prop.primary_image_url,
            ...formatPropertyTypeAndSpecs(prop),
            beds: prop.bedrooms,
            baths: prop.bathrooms,
            area: prop.area_sqft,
            tag: prop.listing_type === 'sale' ? 'For Sale' : 'For Rent',
            isFavorited: true, // Obviously true if coming from favorites table
            uploaded_by: prop.uploaded_by,
            createdAt: prop.created_at
        }));

        res.json({
            success: true,
            favorites,
            count: favorites.length
        });

    } catch (err) {
        console.error("getFavorites error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/properties/owner/:userId — Read-only public profile for a listing owner (Agent or Builder)
// Returns ONLY safe public fields (never passwords, GST/PAN numbers, verification documents, or private flags)
exports.getOwnerPublicProfile = async (req, res) => {
    try {
        const ownerUserId = Number(req.params.userId);
        if (!Number.isInteger(ownerUserId) || ownerUserId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid owner ID" });
        }

        const [userRows] = await pool.query(
            `SELECT
                u.id,
                u.name,
                u.email,
                u.phone,
                u.role,
                u.profile_image,
                u.is_verified,
                u.created_at,
                b.company_name,
                b.website,
                b.description AS builder_description,
                b.experience_years AS builder_experience_years,
                b.city AS builder_city,
                b.state AS builder_state,
                b.verification_status,
                b.total_projects,
                a.professional_title,
                a.about_me,
                a.agency_name,
                a.experience_years AS agent_experience_years,
                a.city AS agent_city
            FROM users u
            LEFT JOIN builders b ON b.user_id = u.id
            LEFT JOIN agents a ON a.user_id = u.id
            WHERE u.id = ? AND u.role IN ('builder', 'agent') AND COALESCE(u.is_blocked, 0) = 0
            LIMIT 1`,
            [ownerUserId]
        );

        if (!userRows || userRows.length === 0) {
            return res.status(404).json({ success: false, message: "Listing owner profile not found" });
        }

        const row = userRows[0];
        const isBuilder = row.role === 'builder';

        const ownerProfile = {
            id: row.id,
            name: row.name,
            role: row.role,
            type: row.role,
            email: row.email || null,
            phone: row.phone || null,
            image: row.profile_image || null,
            profileImage: row.profile_image || null,
            isVerified: Boolean(row.is_verified || row.verification_status === 'verified'),
            verificationStatus: isBuilder ? (row.verification_status || null) : null,
            companyName: isBuilder ? (row.company_name || null) : null,
            website: isBuilder ? (row.website || null) : null,
            totalProjects: isBuilder ? (row.total_projects ?? null) : null,
            agencyName: !isBuilder ? (row.agency_name || null) : null,
            professionalTitle: !isBuilder ? (row.professional_title || null) : null,
            about: isBuilder ? (row.builder_description || null) : (row.about_me || null),
            experienceYears: isBuilder
                ? (row.builder_experience_years ?? null)
                : (row.agent_experience_years ?? null),
            city: isBuilder ? (row.builder_city || null) : (row.agent_city || null),
            state: isBuilder ? (row.builder_state || null) : null,
            memberSince: row.created_at || null,
        };

        const viewerId = req.user?.id || 0;
        let listingsQuery;
        let listingsParams;

        if (row.role === 'agent') {
            listingsQuery = `
                SELECT
                    p.*,
                    pt.name AS property_type_name,
                    pt.category AS property_category,
                    ${VIEWS_SUBQUERY},
                    EXISTS(
                        SELECT 1 FROM favorites f2
                        WHERE f2.property_id = p.id AND f2.user_id = ?
                    ) AS is_favorited,
                    (
                        SELECT pi.image_url
                        FROM property_images pi
                        WHERE pi.property_id = p.id
                        ORDER BY pi.is_primary DESC, pi.sort_order ASC
                        LIMIT 1
                    ) AS primary_image_url
                FROM properties p
                LEFT JOIN property_types pt ON p.property_type_id = pt.id
                LEFT JOIN property_requests pr ON pr.property_id = p.id
                WHERE p.status IN ('active', 'sold', 'rented')
                  AND (
                      (p.uploaded_by = ? AND p.uploaded_by_role = 'agent')
                      OR (pr.agent_id = ? AND pr.status = 'approved')
                  )
                ORDER BY p.created_at DESC
                LIMIT 30
            `;
            listingsParams = [viewerId, ownerUserId, ownerUserId];
        } else {
            listingsQuery = `
                SELECT
                    p.*,
                    pt.name AS property_type_name,
                    pt.category AS property_category,
                    ${VIEWS_SUBQUERY},
                    EXISTS(
                        SELECT 1 FROM favorites f2
                        WHERE f2.property_id = p.id AND f2.user_id = ?
                    ) AS is_favorited,
                    (
                        SELECT pi.image_url
                        FROM property_images pi
                        WHERE pi.property_id = p.id
                        ORDER BY pi.is_primary DESC, pi.sort_order ASC
                        LIMIT 1
                    ) AS primary_image_url
                FROM properties p
                LEFT JOIN property_types pt ON p.property_type_id = pt.id
                WHERE p.status IN ('active', 'sold', 'rented')
                  AND p.uploaded_by = ?
                ORDER BY p.created_at DESC
                LIMIT 30
            `;
            listingsParams = [viewerId, ownerUserId];
        }

        const [listingRows] = await pool.query(listingsQuery, listingsParams);
        const properties = listingRows.map(prop => ({
            id: prop.id,
            title: prop.title,
            price: prop.price,
            purpose: prop.listing_type,
            listing_type: prop.listing_type,
            listingType: prop.listing_type,
            address: prop.address,
            city: prop.city,
            state: prop.state,
            pincode: prop.pincode,
            ...formatPropertyTypeAndSpecs(prop),
            area: prop.area_sqft != null ? `${prop.area_sqft} sq ft` : null,
            description: prop.description,
            status: prop.status,
            isVerified: Boolean(prop.is_verified),
            isFavorited: Boolean(prop.is_favorited),
            image: prop.primary_image_url || null,
            imageUrl: prop.primary_image_url || null,
            uploaded_by: prop.uploaded_by,
            uploaded_by_role: prop.uploaded_by_role,
            owner: {
                id: ownerProfile.id,
                name: ownerProfile.name,
                email: ownerProfile.email,
                phone: ownerProfile.phone,
                image: ownerProfile.image,
                profileImage: ownerProfile.profileImage,
                role: ownerProfile.role,
                type: ownerProfile.type,
                companyName: ownerProfile.companyName,
                agencyName: ownerProfile.agencyName,
                professionalTitle: ownerProfile.professionalTitle,
            },
        }));

        return res.json({
            success: true,
            owner: ownerProfile,
            properties,
            totalProperties: properties.length,
        });
    } catch (err) {
        console.error("getOwnerPublicProfile error:", err);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch owner profile",
            error: err.message,
        });
    }
};
