Use realestate;
SHOW TABLES;

select * from users;
select * from builders;
select * from inquiries;


select * from properties;

select * from property_views;
select * from property_view_mappings;
select * from property_view_options;

select * from property_features;

DESC property_features;
DESC properties;

Select * from property_agent_assignments;

# Tables_in_realestate
Select * from builder_agent_requests;

DESC builders;
DESC builder_agent_requests;
select * from users where name = "Ahmed";
select * from users where role = "buyer";
select * from users where role = "builder";
select * from users where role = "agent";