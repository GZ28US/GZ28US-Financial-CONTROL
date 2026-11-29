-- VOLTA de MIGRATION_home_robot.sql (apaga o diário do robô HOME; nenhum dado de dinheiro mora nele)
drop table if exists home_robot_events;
