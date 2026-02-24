# ER Diagram Changes Summary

## Updates Applied Based on Feedback

### 1. ✅ CUSTOMER Table Updates
- **Changed**: `name` → `full_name` (required)
- **Changed**: `phone` is now **REQUIRED** (not optional)
- **Changed**: `email` is now **OPTIONAL** (not required)

**Rationale**: Phone number is more critical for restaurant reservations (calling customers for confirmations, changes). Email can be optional for customers who prefer phone communication.

---

### 2. ✅ RESTAURANT_TABLE Type Field
- **Changed**: `type: varchar(50)` → `type: ENUM('round', 'square', 'rectangle')`
- **Renamed**: `TABLE` → `RESTAURANT_TABLE` (avoid SQL reserved word)

**Rationale**: 
- Enum ensures data integrity and prevents invalid table types
- Only three shapes needed for restaurant tables
- Better for validation and queries

---

### 3. ✅ TABLE_ALLOCATION Clarification
- **Renamed**: `TABLES_ALLOCATED` → `TABLE_ALLOCATION` (better naming convention)
- **Clarified**: This is a junction table representing an array of tables
- **Changed**: `assigned_by_manager_id` → `assigned_by_user_id` (references Strapi User)

**Rationale**: 
- Junction table pattern for many-to-many relationship (RESERVATION ↔ RESTAURANT_TABLE)
- Multiple TABLE_ALLOCATION rows = array of tables for one reservation
- Using Strapi's built-in User system is cleaner than separate manager entity

---

### 4. ✅ Removed RESTO_MANAGER Entity
- **Removed**: RESTO_MANAGER table entirely
- **Changed**: All manager references now point to Strapi's User (admin_users or plugin users)
- **Updated**: Relationships removed from diagram

**Rationale**: 
- Strapi already has User management built-in
- No need to duplicate user/manager functionality
- Simpler architecture, leverages existing authentication

---

### 5. ✅ Payment Relationship Updated
- **Changed**: RESERVATION "1" → "1" PAYMENT → RESERVATION "1" → "0..*" PAYMENT
- **Reason**: Allows multiple payments (deposit + final, refunds, etc.)

---

### 6. ✅ Removed Status Redundancy
- **Removed**: `tables_allocated: boolean` from RESERVATION
- **Kept**: `status: varchar(20)` (can use values like 'pending_allocation', 'confirmed', etc.)

---

## Key Design Decisions

### Why Junction Table for TABLE_ALLOCATION?
- **Many-to-Many Relationship**: One reservation can have multiple tables (merged tables)
- **Additional Metadata**: Need to store `allocated_at`, `assigned_by_user_id`, `merge_group`
- **Flexibility**: Easy to add/remove tables from a reservation

### Why ENUM for Table Type?
- **Data Integrity**: Prevents invalid values like "circular" or "rect"
- **Query Performance**: Database can optimize enum comparisons
- **Clear API**: Frontend knows exactly what values are valid

### Why Strapi User Instead of RESTO_MANAGER?
- **No Duplication**: Strapi already handles users, authentication, roles
- **Leverage Existing**: Use Strapi's permission system
- **Simpler**: One less table to manage
- **Scalable**: Easy to add more user roles later (waiter, host, etc.)

---

## Implementation Notes for Strapi

Since you're using Strapi, here's how these relationships would work:

```typescript
// TABLE_ALLOCATION.assigned_by_user_id would reference:
// - Either admin::user (admin panel users)
// - Or plugin::users-permissions.user (if using public API users)
// Check your Strapi setup to see which User model to use
```

**Recommendation**: If managers only access via admin panel, use `admin::user`. If they also use public API, use `plugin::users-permissions.user`.

---

## Next Steps

1. ✅ ER Diagram updated
2. ⏭️ Create Strapi Content Types based on this schema
3. ⏭️ Implement relationships and validations
4. ⏭️ Add business logic for table allocation
5. ⏭️ Build frontend components
