@session
Feature: Signing in and out of the console
  The console signs in with an email address and a password, refuses a wrong one, and refuses every sign-up once its
  first account exists. A forgotten password is recovered through a mail.

  Scenario: A visitor is sent to the sign-in form
    Given I am not logged in
    When I go to the organization
    Then I should see the sign-in form
    And I should not be logged in

  Scenario: The owner signs in and out
    Given I am not logged in
    When I log in with the "administrator" user
    Then I should be logged in as "administrator"
    And I should not see the sign-in form
    When I sign out
    Then I should not be logged in
    And I should see the sign-in form

  Scenario: A wrong password is refused
    When I log in as "administrator@example.com" with the password "not-the-right-one"
    Then the login should be refused with "Invalid credentials"
    And I should not be logged in

  Scenario: An empty form is refused before it is sent
    When I log in as "" with the password ""
    Then the login should be refused with "Please enter a valid email address"
    And the login should be refused with "Password is required"

  Scenario: The sign-up is closed once the console has its first account
    When I sign up as "Webship test outsider" with the email of the "developer" user
    Then the sign-up should be refused with "Sign up to the console is restricted"
    And I should not be logged in

  Scenario: A forgotten password is recovered through a mail
    When I ask for a password recovery link for "developer@example.com"
    Then I should see the success message "Recovery email sent"
    And a mail "Password Reset" should reach "developer@example.com"
